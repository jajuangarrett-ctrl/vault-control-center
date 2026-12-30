import {Modal,Notice,TFile,requestUrl,type App} from 'obsidian';
import {isExcludedPath,isSensitivePath} from './data';
import {createButton} from './dom';
import {homeChild,homeName,type HomeEntry} from './saved-homepage';
import type {HomepageController} from './saved-homepage-ui';
import type {LoadedHomepage} from './saved-homepage-store';
import {ANALYSIS_MAX_NEW,ANALYSIS_MAX_SOURCES,ANALYSIS_MAX_TEXT,ANALYSIS_MAX_FILE,ANALYSIS_MAX_BATCH,analysisRequest,parseAnalysisResponse,type AnalysisInput,type FolderAnalysis} from './saved-homepage-analysis';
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
export async function requestAnalysis(apiKey:string,sources:AnalysisInput[],title:string,transport:Transport=requestUrl):Promise<FolderAnalysis>{
  let result:{status:number;json:unknown};let timeout:ReturnType<typeof setTimeout>|undefined;
  try{result=await Promise.race([transport({url:ANALYSIS_URL,method:'POST',contentType:'application/json',throw:false,headers:{Authorization:'Bearer '+apiKey},body:JSON.stringify(analysisRequest(sources,title))}),new Promise<never>((_,reject)=>{timeout=setTimeout(()=>reject(Error('timeout')),240_000);})]);}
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
export async function runHomepageAnalysis(controller:HomepageController,loaded:LoadedHomepage,selected:HomeEntry[],inventory:HomeEntry[],force=false,transport:Transport=requestUrl){
  const app=controller.plugin.app,folder=loaded.manifest.folder,allowed=new Map(inventory.map(e=>[e.path,e]));
  const active=locks.get(app)??new Set<string>();locks.set(app,active);
  if(active.has(folder))throw Error('A review is already running for this folder.');
  if(selected.length>ANALYSIS_MAX_NEW||new Set(selected.map(e=>e.path)).size!==selected.length||selected.some(e=>!analysisEligible(e,folder)||!allowed.has(e.path)||stamp(allowed.get(e.path)!)!==stamp(e)))throw Error('Choose eligible, unchanged entries in this folder only.');
  if(!crypto?.subtle)throw Error('This device cannot verify file contents.');
  active.add(folder);
  try{
    const inventoryStamp=JSON.stringify(inventory);
    const live=()=>JSON.stringify(controller.store.inventory(folder,loaded.manifest.page))===inventoryStamp;
    const stale=()=>Error('Folder contents or homepage changed during review. Reopen and try again; nothing was overwritten.');
    const check=async()=>{if(!live())throw stale();controller.store.invalidate();if((await controller.store.find(folder))?.raw!==loaded.raw||!live())throw stale();};
    await check();
    const prior=loaded.manifest.analysis;
    const old=new Map(prior?.evidence.map(e=>[e.path,e])??[]);
    const chosen=new Set(selected.map(e=>e.path));
    const sources:AnalysisInput[]=[];
    for(const e of old.values()){
      const curr=allowed.get(e.path);if(curr&&analysisEligible(curr,folder)&&!chosen.has(e.path)&&stamp(curr)===e.revision)sources.push({...e,id:''});
    }
    let bytesTotal=0,rawCount=0;
    for(const entry of selected){
      const f=app.vault.getAbstractFileByPath(entry.path);
      if(!(f instanceof TFile)||f.path!==entry.path||stamp(f.stat)!==stamp(entry))throw stale();
      const same=old.get(entry.path);
      if(same?.revision===stamp(entry)){sources.push({...same,id:''});continue;}
      let raw:ArrayBuffer;
      const ext=f.extension.toLowerCase();
      if(TEXT.has(ext)){const text=await app.vault.read(f);const data=encoder.encode(text);if(!text.trim()||data.byteLength>ANALYSIS_MAX_TEXT)throw Error('A selected text file is empty or too large. Nothing was sent.');raw=data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength) as ArrayBuffer;}
      else{raw=await app.vault.readBinary(f);if(!raw.byteLength||raw.byteLength>ANALYSIS_MAX_FILE)throw Error('A selected document is empty or too large. Nothing was sent.');}
      if(stamp(f.stat)!==stamp(entry)||app.vault.getAbstractFileByPath(entry.path)!==f)throw stale();
      const hash=await digest(raw);
      if(same?.digest===hash){sources.push({...same,revision:stamp(entry),id:''});continue;}
      bytesTotal+=raw.byteLength;if(bytesTotal>ANALYSIS_MAX_BATCH)throw Error('Selected files exceed the 4 MB limit. Select fewer and try again.');
      rawCount++;
      const source:AnalysisInput={id:'',path:entry.path,revision:stamp(entry),digest:hash};
      if(TEXT.has(ext))source.text=new TextDecoder('utf-8',{fatal:true}).decode(raw);
      else source.file={filename:'source-'+sources.length+'.'+ext,data:'data:'+MIME[ext]+';base64,'+base64(new Uint8Array(raw)),pdf:ext==='pdf'};
      sources.push(source);
    }
    if(!sources.length)throw Error('Choose at least one eligible document to review.');
    if(sources.length>ANALYSIS_MAX_SOURCES)throw Error('This review has reached 120 sources. Choose a smaller folder.');
    sources.sort((a,b)=>a.path.localeCompare(b.path));sources.forEach((s,i)=>s.id='source-'+(i+1));
    const sameEvidence=prior&&sources.length===prior.evidence.length&&sources.every(s=>s.evidence!==undefined&&old.get(s.path)?.digest===s.digest);
    let analysis:FolderAnalysis;
    if(sameEvidence&&!force&&!rawCount){
      // Metadata-only changes retain existing reasoning and refresh signatures without another API request.
      analysis={...prior,evidence:sources.map(s=>({path:s.path,revision:s.revision,digest:s.digest,evidence:s.evidence!,reviewed:s.reviewed!}))};
    }else{
      const key=await keyFor(app);await check();analysis=await requestAnalysis(key,sources,loaded.manifest.title,transport);
    }
    await check();
    const result=await controller.store.save({...loaded.manifest,analysis},loaded,inventoryStamp);
    await controller.changed(result.loaded);
    return {reviewed:rawCount,used:sources.length,api:!(sameEvidence&&!force&&!rawCount)};
  }finally{active.delete(folder);}
}
export function openHomepageAnalysis(controller:HomepageController,loaded:LoadedHomepage){
  new class extends Modal {
    onOpen(){
      this.titleEl.setText('Analyze folder contents · Astra High');
      const e=this.contentEl;e.addClass('fjg-vcc-hp-analysis-picker');const folder=loaded.manifest.folder;
      let inventory:HomeEntry[];
      try{inventory=controller.store.inventory(folder,loaded.manifest.page);}catch(err){e.createEl('p',{text:err instanceof Error?err.message:'Cannot read folder inventory.'});return;}
      const {eligible,changed,unchanged}=reviewCandidates(inventory,folder,loaded.manifest.analysis);changed.sort((a,b)=>b.mtime-a.mtime||a.path.localeCompare(b.path));
      e.createEl('p',{text:'Read selected files, compare them with previously reviewed evidence, and synthesize developments, decisions, risks, questions and recommended next steps. Source links appear in the homepage. Review is manual and uses your existing OpenAI account with GPT-6.3 Astra, high reasoning.'});
      e.createEl('p',{text:'Only select files you are authorized to send to OpenAI. Do not select student, personnel, or other confidential records. The evidence and findings are saved inside the homepage HTML and will follow your vault sync. Markdown and text contents, and entire selected Word/PDF/PowerPoint/Excel documents, plus cached evidence from previous reviews, are sent for analysis. PDF pages and text are reviewed at low image detail; Office documents use extracted text and spreadsheets use limited sheet rows. No source files or task records are edited. OpenAI API charges apply; no automatic background requests.'});
      e.createEl('p',{text:`${eligible.length} eligible files · ${unchanged.length} unchanged reviewed · ${changed.length} new or changed · other folder files are not analyzed.`});
      const selected=new Map<string,HomeEntry>();let busy=false,limit=50;
      const filter=e.createEl('input',{attr:{type:'search',placeholder:'Find new or changed files…','aria-label':'Filter eligible files'}});
      const bulk=e.createDiv({cls:'fjg-vcc-hp-dialog-actions'});
      const list=e.createDiv({cls:'fjg-vcc-summary-list'}),controls=e.createDiv({cls:'fjg-vcc-summary-controls'}),selection=controls.createSpan({attr:{role:'status'}}),status=e.createEl('p',{attr:{role:'status','aria-live':'polite'}});
      const run=async(force=false)=>{
        if(busy)return;busy=true;sync();status.setText('Astra is comparing your reviewed evidence. Your existing homepage is safe while it works.');
        try{const result=await runHomepageAnalysis(controller,loaded,[...selected.values()],inventory,force);this.close();new Notice(result.api?`Folder review updated from ${result.used} sources (${result.reviewed} newly read).`:'Source contents unchanged; no AI request made.');}
        catch(err){status.setText(err instanceof Error?err.message:'Review failed; previous homepage kept.');}
        finally{busy=false;sync();}
      };
      const analyze=createButton(controls,{label:'Analyze selected files',icon:'sparkles',className:'mod-cta',onClick:()=>void run(false)});
      const resynthesize=createButton(controls,{label:'Re-evaluate reviewed evidence',icon:'refresh-cw',onClick:()=>void run(true)});
      const sync=()=>{selection.setText(`${selected.size} / ${ANALYSIS_MAX_NEW} selected`);analyze.disabled=busy||!selected.size;resynthesize.disabled=busy||!unchanged.length||selected.size>0;filter.disabled=busy;list.querySelectorAll<HTMLInputElement>('input').forEach(x=>x.disabled=busy||(!x.checked&&selected.size>=ANALYSIS_MAX_NEW));};
      const draw=()=>{list.empty();const q=filter.value.trim().toLowerCase();const matching=changed.filter(x=>x.path.slice(folder.length+1).toLowerCase().includes(q));for(const entry of matching.slice(0,limit)){const row=list.createEl('label',{cls:'fjg-vcc-summary-choice'}),box=row.createEl('input',{type:'checkbox'});box.checked=selected.has(entry.path);row.createSpan({text:entry.path.slice(folder.length+1)});row.createEl('small',{text:Math.ceil(entry.size/1024)+' KB'});box.onchange=()=>{if(box.checked&&selected.size<ANALYSIS_MAX_NEW)selected.set(entry.path,entry);else selected.delete(entry.path);box.checked=selected.has(entry.path);sync();};}
        if(matching.length>limit)createButton(list,{label:'Show more',onClick:()=>{limit+=50;draw();}});
        if(!matching.length)list.createEl('p',{text:'No new or changed eligible files match.'});sync();};
      createButton(bulk,{label:'Select next 12 visible files',onClick:()=>{if(busy)return;const q=filter.value.trim().toLowerCase();for(const entry of changed)if(selected.size<ANALYSIS_MAX_NEW&&entry.path.slice(folder.length+1).toLowerCase().includes(q))selected.set(entry.path,entry);draw();}});
      createButton(bulk,{label:'Clear selection',onClick:()=>{if(!busy){selected.clear();draw();}}});
      filter.oninput=()=>{limit=50;draw();};draw();
    }
  }(controller.plugin.app).open();
}
