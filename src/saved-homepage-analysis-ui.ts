import {Modal,Notice,TFile,requestUrl,Platform,type App} from 'obsidian';
import {isExcludedPath,isSensitivePath} from './data';
import {createButton} from './dom';
import {homeChild,type HomeEntry} from './saved-homepage';
import type {HomepageController} from './saved-homepage-ui';
import type {LoadedHomepage} from './saved-homepage-store';
import {InvalidReviewResult,ANALYSIS_MAX_NEW,ANALYSIS_MAX_SOURCES,ANALYSIS_MAX_TEXT,ANALYSIS_MAX_FILE,ANALYSIS_MAX_BATCH,analysisRequest,groupAnalysisRequest,parseAnalysisResponse,type AnalysisInput,type FolderAnalysis} from './saved-homepage-analysis';
import {createCodexReview,type ReviewEngine} from './saved-homepage-codex';
export const ANALYSIS_URL='https://api.openai.com/v1/responses';
const TEXT=new Set(['md','txt','csv','tsv']);
const MIME:Record<string,string>={pdf:'application/pdf',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'};
const stamp=(f:{mtime:number;size:number})=>f.mtime+':'+f.size;
const locks=new WeakMap<App,Set<string>>();
const encoder=new TextEncoder();
const sensitive=/(?:^|\/)(?:personnel|student records?|disciplinary|evaluations?|case notes?|protected records?|confidential|correspondence)(?:\/|$)|email[_ -]|roster|student list/i;
export function analysisEligible(e:HomeEntry,folder:string):boolean{
  const extension=e.path.split('.').pop()?.toLowerCase()??'';
  return e.kind==='file'&&homeChild(e.path,folder)&&!isSensitivePath(e.path)&&!isExcludedPath(e.path)&&!sensitive.test(e.path)&&!/(?:^|\/)(?:Folder Home\.md|_folder-home-summary\.json)$/i.test(e.path)&&e.size>0&&(TEXT.has(extension)?e.size<=ANALYSIS_MAX_TEXT:!!MIME[extension]&&e.size<=ANALYSIS_MAX_FILE);
}
export function reviewCandidates(entries:HomeEntry[],folder:string,prior?:FolderAnalysis){
  const old=new Map(prior?.evidence.map(e=>[e.path,e.revision])??[]);
  const eligible=entries.filter(e=>analysisEligible(e,folder));
  return {eligible,changed:eligible.filter(e=>old.get(e.path)!==stamp(e)),unchanged:eligible.filter(e=>old.get(e.path)===stamp(e))};
}
type KeyProvider={resolveOpenAiApiKey?:()=>Promise<string>};
async function keyFor(app:App):Promise<string>{
  try{const manager=(app as App&{plugins?:{getPlugin?:(id:string)=>KeyProvider|null}}).plugins?.getPlugin?.('fjg-task-manager');const key=await manager?.resolveOpenAiApiKey?.();if(typeof key==='string'&&key.trim())return key.trim();}catch{}
  throw Error('Enable FJG Objective Manager with your existing OpenAI connection, then try again.');
}
type Transport=(options:Parameters<typeof requestUrl>[0])=>Promise<{status:number;json:unknown}>;
export async function requestAnalysis(apiKey:string,sources:AnalysisInput[],title:string,transport:Transport=requestUrl,request=analysisRequest(sources,title)):Promise<FolderAnalysis>{
  let result:{status:number;json:unknown};let timeout:ReturnType<typeof setTimeout>|undefined;
  try{result=await Promise.race([transport({url:ANALYSIS_URL,method:'POST',contentType:'application/json',throw:false,headers:{Authorization:'Bearer '+apiKey},body:JSON.stringify(request)}),new Promise<never>((_,reject)=>{timeout=setTimeout(()=>reject(Error('timeout')),240_000);})]);}
  catch{throw Error('Astra review did not respond. The previous homepage was kept.');}
  finally{if(timeout)clearTimeout(timeout);}
  if(result.status===429)throw Error('OpenAI rate limit or quota reached. Previous review kept.');
  if([401,403].includes(result.status))throw Error('OpenAI did not accept the existing Objective Manager connection.');
  if(result.status===400||result.status===404)throw Error('The OpenAI project could not run Astra High or a selected document format. No fallback was used; the prior homepage was kept.');
  if(result.status<200||result.status>=300)throw Error('OpenAI could not complete the review; previous homepage kept.');
  return parseAnalysisResponse(result.json,sources);
}
function base64(bytes:Uint8Array):string{let raw='';for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(raw);}
const digest=async(bytes:ArrayBuffer)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
export type ReviewProgress={stage:'reading'|'reviewing'|'consolidating'|'retrying';done:number;total:number;requests:number};
export async function runHomepageAnalysis(controller:HomepageController,loaded:LoadedHomepage,selected:HomeEntry[],inventory:HomeEntry[],force=false,transport:Transport=requestUrl,onProgress?:(p:ReviewProgress)=>void,cancelled:()=>boolean=()=>false,engine?:ReviewEngine){
  const app=controller.plugin.app,folder=loaded.manifest.folder,allowed=new Map(inventory.map(e=>[e.path,e]));
  const active=locks.get(app)??new Set<string>();locks.set(app,active);
  if(active.has(folder))throw Error('A review is already running for this folder.');
  if(new Set(selected.map(e=>e.path)).size!==selected.length||selected.some(e=>!analysisEligible(e,folder)||!allowed.has(e.path)||stamp(allowed.get(e.path)!)!==stamp(e)))throw Error('Choose eligible, unchanged entries in this folder only.');
  if(!crypto?.subtle)throw Error('This device cannot verify file contents.');
  active.add(folder);
  try{
    const inventoryStamp=JSON.stringify(inventory);
    const live=()=>JSON.stringify(controller.store.inventory(folder,loaded.manifest.page))===inventoryStamp;
    const stale=()=>Error('Folder contents or homepage changed during review. Reopen and try again; nothing was overwritten.');
    const check=async()=>{if(cancelled())throw Error('Review cancelled. Your previous homepage was kept.');if(!live())throw stale();controller.store.invalidate();if((await controller.store.find(folder))?.raw!==loaded.raw||!live())throw stale();};
    await check();
    const prior=loaded.manifest.analysis;
    const old=new Map(prior?.evidence.map(e=>[e.path,e])??[]);
    const chosen=new Set(selected.map(e=>e.path));
    const sources:AnalysisInput[]=[];
    for(const e of old.values()){
      const curr=allowed.get(e.path);if(curr&&analysisEligible(curr,folder)&&!chosen.has(e.path)&&stamp(curr)===e.revision)sources.push({...e,id:''});
    }
    let bytesTotal=0,rawCount=0,done=0,requests=0;
    let batch:AnalysisInput[]=[];
    let key:string|undefined;
    const progress=(stage:ReviewProgress['stage'])=>onProgress?.({stage,done,total:selected.length,requests});
    const identify=(items:AnalysisInput[])=>items.sort((a,b)=>a.path.localeCompare(b.path)).map((s,i)=>({...s,id:'source-'+(i+1)}));
    const askRequest=async(ordered:AnalysisInput[],stage:ReviewProgress['stage'],request:ReturnType<typeof analysisRequest>)=>{
      await check();if(!engine)key??=await keyFor(app);await check();
      const call=async(req:typeof request,phase:ReviewProgress['stage'])=>{requests++;progress(phase);const result=engine?await engine.request(ordered,loaded.manifest.title,req):await requestAnalysis(key!,ordered,loaded.manifest.title,transport,req);await check();return result;};
      try{return await call(request,stage);}catch(error){
        if(!engine||!(error instanceof InvalidReviewResult))throw error;
        // Retry ONLY a malformed Codex response, once, keeping completed batches.
        await check();
        const expected=ordered.filter(s=>s.evidence===undefined).map(s=>s.id);
        try{return await call({...request,instructions:request.instructions+'\nThe preceding response failed validation: '+error.reason+'. Correct that issue. Return exactly '+expected.length+' source_updates with IDs '+JSON.stringify(expected)+', each once, and exactly one overview. Keep evidence under 1800 characters and findings under 800. Cite 1–12 distinct valid IDs per finding. Omit nonessential findings.'},'retrying');}
        catch(e){if(e instanceof InvalidReviewResult)throw Error('Codex request '+requests+' failed validation after one retry ('+e.reason+'). Previous homepage kept.');throw e;}
      }
    };
    const ask=async(items:AnalysisInput[],stage:ReviewProgress['stage'])=>{const ordered=identify(items);return askRequest(ordered,stage,analysisRequest(ordered,loaded.manifest.title));};
    const flush=async()=>{
      if(!batch.length)return;
      const result=await ask(batch,'reviewing');
      sources.push(...result.evidence.map(e=>({...e,id:''})));batch=[];bytesTotal=0;
    };
    // Read one bounded batch at a time. Older evidence stays local until synthesis.
    // If the whole review fits a single request, keep the existing economical fast path.
    for(const entry of selected){
      await check();progress('reading');
      const f=app.vault.getAbstractFileByPath(entry.path);
      if(!(f instanceof TFile)||f.path!==entry.path||stamp(f.stat)!==stamp(entry))throw stale();
      const same=old.get(entry.path);
      if(same?.revision===stamp(entry)){sources.push({...same,id:''});done++;continue;}
      let raw:ArrayBuffer;
      const ext=f.extension.toLowerCase();let text:string|undefined;
      if(TEXT.has(ext)){const content=await app.vault.read(f);const data=encoder.encode(content);if(data.byteLength>ANALYSIS_MAX_TEXT)throw Error('A selected text file is too large. Previous review kept.');raw=data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength) as ArrayBuffer;text=content;}
      else{raw=await app.vault.readBinary(f);if(!raw.byteLength||raw.byteLength>ANALYSIS_MAX_FILE)throw Error('A selected document is empty or too large. Previous review kept.');}
      if(stamp(f.stat)!==stamp(entry)||app.vault.getAbstractFileByPath(entry.path)!==f)throw stale();
      const hash=await digest(raw);
      if(same?.digest===hash){sources.push({...same,revision:stamp(entry),id:''});done++;continue;}
      if(batch.length>=(engine?6:ANALYSIS_MAX_NEW)||bytesTotal+raw.byteLength>ANALYSIS_MAX_BATCH)await flush();
      const source:AnalysisInput={id:'',path:entry.path,revision:stamp(entry),digest:hash};
      if(TEXT.has(ext))source.text=text||'(Empty text file.)';
      else source.file={filename:'source-'+rawCount+'.'+ext,data:'data:'+MIME[ext]+';base64,'+base64(new Uint8Array(raw)),pdf:ext==='pdf'};
      batch.push(source);bytesTotal+=raw.byteLength;rawCount++;done++;
    }
    if(!sources.length&&!batch.length){
      if(!prior)throw Error('Choose at least one eligible document to review.');
      // All previously reviewed files were deleted or became ineligible. Clear only the analysis.
      await check();const {analysis:removed,...draft}=loaded.manifest;
      const result=await controller.store.save(draft,loaded,inventoryStamp,"review");await controller.changed(result.loaded);
      return {reviewed:0,used:0,api:false};
    }
    const sameEvidence=prior&&!batch.length&&sources.length===prior.evidence.length&&sources.every(s=>s.evidence!==undefined&&old.get(s.path)?.digest===s.digest);
    let analysis:FolderAnalysis;
    if(sameEvidence&&!force&&!rawCount){
      analysis={...prior,evidence:identify(sources).map(s=>({path:s.path,revision:s.revision,digest:s.digest,evidence:s.evidence!,reviewed:s.reviewed!}))};
    }else if(!requests&&sources.length+batch.length<=ANALYSIS_MAX_SOURCES){
      // Small initial/refresh: new raw documents + existing summaries in one call.
      analysis=await ask([...sources,...batch],'reviewing');
    }else{
      // Extract bounded source summaries first, then consolidate the whole folder.
      await flush();
      const ordered=identify(sources);let groups:FolderAnalysis[]=[];
      for(let i=0;i<ordered.length;i+=ANALYSIS_MAX_SOURCES)groups.push(await ask(ordered.slice(i,i+ANALYSIS_MAX_SOURCES),'consolidating'));
      while(groups.length>1){
        const next:FolderAnalysis[]=[];
        for(let i=0;i<groups.length;i+=6){
          const part=groups.slice(i,i+6);if(part.length===1){next.push(part[0]);continue;}
          await check();const merge=groupAnalysisRequest(part,loaded.manifest.title);
          const result=await askRequest(merge.sources,'consolidating',merge.request);
          next.push({...result,evidence:part.flatMap(g=>g.evidence)});
        }
        groups=next;
      }
      analysis=groups[0];
    }
    const eligible=inventory.filter(e=>analysisEligible(e,folder)).length;
    analysis={...analysis,coverage:{eligible,excluded:inventory.filter(e=>e.kind==='file').length-eligible}};
    await check();
    const result=await controller.store.save({...loaded.manifest,analysis},loaded,inventoryStamp,"review");
    await controller.changed(result.loaded);
    return {reviewed:rawCount,used:analysis.evidence.length,api:requests>0};
  }finally{active.delete(folder);}
}
export function openHomepageAnalysis(controller:HomepageController,loaded:LoadedHomepage){
  new class extends Modal {
    private cancelled=false;
    onClose(){this.cancelled=true;}
    onOpen(){
      this.titleEl.setText('Analyze folder contents · Astra High');
      const e=this.contentEl;e.addClass('fjg-vcc-hp-analysis-picker','fjg-vcc-summary-picker');const folder=loaded.manifest.folder;
      let inventory:HomeEntry[];
      try{inventory=controller.store.inventory(folder,loaded.manifest.page);}catch(err){e.createEl('p',{text:err instanceof Error?err.message:'Cannot read folder inventory.'});return;}
      const {eligible,changed,unchanged}=reviewCandidates(inventory,folder,loaded.manifest.analysis);changed.sort((a,b)=>b.mtime-a.mtime||a.path.localeCompare(b.path));
      e.createEl('p',{text:'Review the entire eligible folder, including subfolders, in automatic batches. On later runs, read only new or changed files and compare them with previously reviewed evidence, and synthesize developments, decisions, risks, questions and recommended next steps. Source links appear in the homepage. Review is manual, with Astra high reasoning. Choose the review provider below.'});
      e.createEl('p',{text:'Review all includes every eligible new or changed file listed here, even outside the current search filter. Use the selective option if you need to exclude documents. Only review files you are authorized to send to OpenAI. Do not select student, personnel, or other confidential records. The evidence and findings are saved inside the homepage HTML and will follow your vault sync. Markdown and text contents, and entire selected Word/PDF/PowerPoint/Excel documents, plus cached evidence from previous reviews, are sent for analysis. PDF pages and text are reviewed at low image detail; Office documents use extracted text and spreadsheets use limited sheet rows. No source files or task records are edited. OpenAI API charges apply when you choose the API; Codex plan usage applies when you choose Codex. No automatic background requests.'});
      e.createEl('p',{text:`${eligible.length} eligible files · ${unchanged.length} unchanged reviewed · ${changed.length} new or changed · other folder files are not analyzed.`});
      const provider=e.createEl('select',{attr:{'aria-label':'Review provider'}});
      provider.createEl('option',{text:'OpenAI API · GPT-6.3 Astra High',value:'api'});
      if(Platform.isDesktopApp&&Platform.isMacOS){provider.createEl('option',{text:'Codex plan · GPT-6 Astra High (Mac)',value:'codex'});provider.value='codex';}
      const providerNote=e.createEl('p',{text:'API uses your existing Objective Manager API connection. Codex plan review is available on Mac with a signed-in Codex CLI; mobile can use the API or read a synced homepage.'});
      provider.onchange=()=>providerNote.setText(provider.value==='codex'?'Uses your signed-in Codex plan, not your API key. Word, Excel, PowerPoint and PDF are locally extracted as text (up to 80,000 characters per file); PDF uses local text extraction. Source summaries produced on earlier runs are reused. Scanned pages and images are not reviewed. No fallback to API.':'API uses your existing Objective Manager API connection and submits approved attachments inline.');
      provider.dispatchEvent(new Event('change'));
      const selected=new Map<string,HomeEntry>();let busy=false,limit=50;
      const filter=e.createEl('input',{attr:{type:'search',placeholder:'Find new or changed files…','aria-label':'Filter eligible files'}});
      const bulk=e.createDiv({cls:'fjg-vcc-hp-dialog-actions'});
      const list=e.createDiv({cls:'fjg-vcc-summary-list'}),controls=e.createDiv({cls:'fjg-vcc-summary-controls'}),selection=controls.createSpan({attr:{role:'status'}}),status=e.createEl('p',{attr:{role:'status','aria-live':'polite'}});
      const run=async(entries:HomeEntry[],force=false)=>{
        if(busy)return;this.cancelled=false;busy=true;sync();status.setText('Preparing review. Your previous homepage stays safe until the entire review succeeds.');
        try{const result=await runHomepageAnalysis(controller,loaded,entries,inventory,force,requestUrl,p=>{
          status.setText(p.stage==='retrying'? `Retrying invalid Codex response · ${p.requests} AI requests started · ${p.done}/${p.total} files checked`:p.stage==='consolidating'? `Consolidating folder evidence · ${p.requests} AI requests started · ${p.done}/${p.total} files checked`: `Reviewing files · ${p.done}/${p.total} checked · ${p.requests} AI requests started`);
        },()=>this.cancelled,provider.value==='codex'?createCodexReview(()=>this.cancelled):undefined);this.close();new Notice(result.api?`Folder review updated from ${result.used} sources (${result.reviewed} newly read).`:result.used?'Source contents unchanged; no AI request made.':'No eligible reviewed sources remain; analysis cleared.');}
        catch(err){if(!this.cancelled)status.setText(err instanceof Error?err.message:'Review failed; previous homepage kept.');}
        finally{busy=false;if(!this.cancelled)sync();}
      };
      const approveAll=createButton(controls,{label:loaded.manifest.analysis?'Refresh new or changed files':'Review all eligible files',icon:'sparkles',className:'mod-cta',onClick:()=>void run(changed)});
      const analyze=createButton(controls,{label:'Analyze selected files',icon:'sparkles',onClick:()=>void run([...selected.values()])});
      const resynthesize=createButton(controls,{label:'Re-evaluate reviewed evidence',icon:'refresh-cw',onClick:()=>void run([],true)});
      const cancel=createButton(controls,{label:'Stop review',icon:'x',onClick:()=>{this.cancelled=true;this.close();new Notice('Stopping after the current request, if any. Previous homepage kept.');}});
      const sync=()=>{selection.setText(`${selected.size} selected manually · ${changed.length} files pending full review`);approveAll.disabled=busy||(!eligible.length&&!loaded.manifest.analysis);analyze.disabled=busy||!selected.size;resynthesize.disabled=busy||!unchanged.length||selected.size>0;cancel.disabled=!busy;provider.disabled=busy;filter.disabled=busy;list.querySelectorAll<HTMLInputElement>('input').forEach(x=>x.disabled=busy);};
      const draw=()=>{list.empty();const q=filter.value.trim().toLowerCase();const matching=changed.filter(x=>x.path.slice(folder.length+1).toLowerCase().includes(q));for(const entry of matching.slice(0,limit)){const row=list.createEl('label',{cls:'fjg-vcc-summary-choice'}),box=row.createEl('input',{type:'checkbox'});box.checked=selected.has(entry.path);row.createSpan({text:entry.path.slice(folder.length+1)});row.createEl('small',{text:Math.ceil(entry.size/1024)+' KB'});box.onchange=()=>{if(box.checked)selected.set(entry.path,entry);else selected.delete(entry.path);box.checked=selected.has(entry.path);sync();};}
        if(matching.length>limit)createButton(list,{label:'Show more',onClick:()=>{limit+=50;draw();}});
        if(!matching.length)list.createEl('p',{text:'No new or changed eligible files match.'});sync();};
      createButton(bulk,{label:'Select all matching files',onClick:()=>{if(busy)return;const q=filter.value.trim().toLowerCase();for(const entry of changed)if(entry.path.slice(folder.length+1).toLowerCase().includes(q))selected.set(entry.path,entry);draw();}});
      createButton(bulk,{label:'Clear selection',onClick:()=>{if(!busy){selected.clear();draw();}}});
      filter.oninput=()=>{limit=50;draw();};draw();
    }
  }(controller.plugin.app).open();
}
