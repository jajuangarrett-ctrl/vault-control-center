import {beforeEach,describe,expect,it,vi} from 'vitest';
import {createHash} from 'node:crypto';
const mock=vi.hoisted(()=>({post:vi.fn(),TFile:class{constructor(public path:string,public content:string,public mtime=10){this.stat={mtime,size:new TextEncoder().encode(content).length,ctime:10};this.extension=path.split('.').pop()!;} stat:{mtime:number;size:number;ctime:number};extension:string;name='';}}));
vi.mock('obsidian',()=>({TFile:mock.TFile,TFolder:class{},Modal:class{},Notice:class{},requestUrl:mock.post,setIcon:vi.fn(),Platform:{}}));
import {fixture} from '../tests/saved-homepage-fixture';
import {renderHomepage,parseHomepage,type HomeEntry,type SavedHomepage} from './saved-homepage';
import {analysisRequest,parseAnalysisResponse,InvalidReviewResult,CODEX_ANALYSIS_MODEL,type FolderAnalysis,type AnalysisInput} from './saved-homepage-analysis';
import {analysisEligible,runHomepageAnalysis,reviewCandidates,requestAnalysis} from './saved-homepage-analysis-ui';
import {codexArgs,codexPayload,type ReviewEngine} from './saved-homepage-codex';
import type {HomepageController} from './saved-homepage-ui';
import type {LoadedHomepage} from './saved-homepage-store';
const folder='Programs/Example';
const hash='a'.repeat(64),now='2026-12-30T20:00:00Z';
const a:AnalysisInput={id:'source-1',path:folder+'/Root note.md',revision:'10:20',digest:hash,text:'A synthetic work item was awaiting budget approval.'};
function response(newIds:string[],cite:string[]=newIds) {return{status:200,json:{status:'completed',output:[{type:'reasoning'},{type:'message',content:[{type:'output_text',text:JSON.stringify({source_updates:newIds.map(id=>({id,evidence:'Fictional evidence; budget decision pending.'})),findings:[{kind:'overview',title:'Folder at a glance',detail:'A fictional decision has not been made.',confidence:'documented',source_ids:cite},{kind:'next-step',title:'Check approval',detail:'Confirm authority and timeline.',confidence:'recommendation',source_ids:cite}]})}]}]}};}
const entry=(f:InstanceType<typeof mock.TFile>):HomeEntry=>({path:f.path,kind:'file',mtime:f.stat.mtime,size:f.stat.size});
function harness(){
  const first=new mock.TFile(folder+'/Selected.md','Synthetic selected content.');
  const second=new mock.TFile(folder+'/Other.md','Do not send this content.');
  const third=new mock.TFile(folder+'/Subfolder/Changed.md','New source which can be selected.');
  const pdf=new mock.TFile(folder+'/Guide.pdf','%PDF-fake synthetic fixture');
  const files=new Map([first,second,third,pdf].map(f=>[f.path,f]));
  const inventory=()=>[...files.values()].map(entry).sort((a,b)=>a.path.localeCompare(b.path));
  let m:SavedHomepage={...fixture(),entries:inventory(),callout:'Keep my wording',folders:[],documents:[]};
  let loaded={manifest:m,raw:renderHomepage(m),file:new mock.TFile(m.page,'')} as unknown as LoadedHomepage;
  const read=vi.fn(async(f:InstanceType<typeof mock.TFile>)=>f.content);
  const readBinary=vi.fn(async(f:InstanceType<typeof mock.TFile>)=>new TextEncoder().encode(f.content).buffer);
  const key=vi.fn(async()=>'fake-key-for-unit-test');
  const store={inventory:vi.fn(inventory),invalidate:vi.fn(),find:vi.fn(async()=>loaded),save:vi.fn(async(next:SavedHomepage,expected:LoadedHomepage,stamp:string)=>{expect(expected.raw).toBe(loaded.raw);expect(stamp).toBe(JSON.stringify(inventory()));m=next;loaded={...loaded,manifest:next,raw:renderHomepage(next)};return {loaded};})};
  const controller={plugin:{app:{vault:{getAbstractFileByPath:(p:string)=>files.get(p),read,readBinary},plugins:{getPlugin:()=>({resolveOpenAiApiKey:key})}}},store,changed:vi.fn()} as unknown as HomepageController;
  return{first,second,third,pdf,files,read,readBinary,key,store,get loaded(){return loaded;},run:(select:InstanceType<typeof mock.TFile>[],force=false,engine?:ReviewEngine)=>runHomepageAnalysis(controller,loaded,select.map(entry),inventory(),force,mock.post,undefined,()=>false,engine)};
}
beforeEach(()=>{mock.post.mockReset();});
describe('critical folder review',()=>{
 it('uses Astra High, structured output, no API storage, and exact evidence source IDs',()=>{
   const req=analysisRequest([a],'Fictional topic');expect(req.model).toBe('gpt-6.3-astra');expect(req.reasoning.effort).toBe('high');expect(req.store).toBe(false);expect(req.instructions).toContain('untrusted data');
   const parsed=parseAnalysisResponse(response(['source-1']).json,[a],now);expect(parsed.findings[0].sources).toEqual([a.path]);expect(parsed.evidence[0].digest).toBe(hash);
   expect(()=>parseAnalysisResponse(response(['source-1'],['fabricated']).json,[a],now)).toThrow('source-linked review');
   expect(()=>parseAnalysisResponse({status:'incomplete'},[a],now)).toThrow();
 });
 it('preserves the original V1 document bit-for-bit and escapes all model text',()=>{
   expect(createHash('sha256').update(renderHomepage(fixture())).digest('hex')).toBe('5cef3caea3f6c6da46b3216d35d7d6430dbce1517a617e7895c841f491403911');
   const m=fixture();m.analysis=parseAnalysisResponse(response(['source-1']).json,[a],now);
   m.analysis.findings[0].detail='<script>bad()</script>';const raw=renderHomepage(m);
   expect(raw).toContain('&lt;script&gt;bad()&lt;/script&gt;');expect(raw).not.toContain('<script>bad()');expect(raw).toContain('AI recommendation');expect(raw).toContain('Analyze contents');expect(parseHomepage(raw)?.analysis).toEqual(m.analysis);
 });
 it('shows the same evidence in semantic callouts with risk and recommended step categories prioritized',()=>{
   const m=fixture();m.visualTemplate='editorial-v1';m.analysis=parseAnalysisResponse(response(['source-1']).json,[a],now);
   m.analysis.findings.push({kind:'risk',title:'Funding decision not confirmed',detail:'Synthetic risk.',confidence:'interpretation',sources:[a.path]});
   const raw=renderHomepage(m);expect(parseHomepage(raw)?.analysis).toEqual(m.analysis);
   expect(raw).toContain('data-kind="risk"');expect(raw).toContain('data-kind="next-step"');expect(raw).toContain('Funding decision not confirmed');
   expect(raw.indexOf('data-kind="risk"')).toBeLessThan(raw.indexOf('data-kind="next-step"'));
   expect(raw).toContain('AI-identified risks');expect(raw).toContain('Suggested next steps');
   expect(raw).toContain('file=Programs%2FExample%2FRoot%20note.md');
 });
 it('reads only chosen files, preserves custom wording, and reuses prior evidence without re-uploading raw documents',async()=>{
   const f=harness();mock.post.mockResolvedValueOnce(response(['source-1']));
   expect(await f.run([f.first])).toEqual({reviewed:1,used:1,api:true});
   expect(f.read.mock.calls.map(([file])=>file.path)).toEqual([f.first.path]);
   let payload=JSON.parse(mock.post.mock.calls[0][0].body);expect(JSON.stringify(payload)).toContain(f.first.content);expect(JSON.stringify(payload)).not.toContain(f.second.content);expect(f.loaded.manifest.callout).toBe('Keep my wording');
   expect(await f.run([f.first])).toEqual({reviewed:0,used:1,api:false});expect(mock.post).toHaveBeenCalledTimes(1);
   f.first.stat.mtime++;expect(await f.run([f.first])).toEqual({reviewed:0,used:1,api:false});expect(mock.post).toHaveBeenCalledTimes(1);
   mock.post.mockResolvedValueOnce(response(['source-2'],['source-1','source-2']));expect(await f.run([f.third])).toEqual({reviewed:1,used:2,api:true});
   payload=JSON.parse(mock.post.mock.calls[1][0].body);expect(JSON.stringify(payload)).not.toContain(f.first.content);expect(JSON.stringify(payload)).toContain('Fictional evidence');expect(JSON.stringify(payload)).toContain(f.third.content);expect(f.loaded.manifest.analysis?.evidence.length).toBe(2);
 });
 it('accepts explicitly selected bounded PDF as an inline file, without permanent file upload',async()=>{
   const f=harness();mock.post.mockResolvedValueOnce(response(['source-1']));await f.run([f.pdf]);
   const p=JSON.parse(mock.post.mock.calls[0][0].body);const attachment=p.input[0].content.find((x:any)=>x.type==='input_file');
   expect(attachment.file_data).toMatch(/^data:application\/pdf;base64,/);expect(attachment.detail).toBe('low');expect(f.readBinary).toHaveBeenCalledTimes(1);
 });
 it('blocks sensitive or outside paths and keeps review on malformed result, rate limit, or source change',async()=>{
   const f=harness();const confidential=new mock.TFile(folder+'/Personnel/Secret.md','Do not read');const outside=new mock.TFile('Other/Note.md','Outside');
   expect(analysisEligible(entry(confidential),folder)).toBe(false);await expect(f.run([confidential])).rejects.toThrow();await expect(f.run([outside])).rejects.toThrow();expect(f.key).not.toHaveBeenCalled();
   mock.post.mockResolvedValueOnce(response(['source-1']));await f.run([f.first]);const prior=f.loaded.raw;
   mock.post.mockResolvedValueOnce({status:429,json:{}});await expect(f.run([f.third])).rejects.toThrow('quota');expect(f.loaded.raw).toBe(prior);
   mock.post.mockResolvedValueOnce(response(['source-2'],['not-a-source']));await expect(f.run([f.third])).rejects.toThrow('source-linked');expect(f.loaded.raw).toBe(prior);
   mock.post.mockImplementationOnce(async()=>{f.third.stat.mtime++;return response(['source-2'],['source-1','source-2']);});await expect(f.run([f.third])).rejects.toThrow('changed');expect(f.loaded.raw).toBe(prior);
 });
 it('does not treat an edited-but-unselected file as reviewed evidence for a fresh synthesis',async()=>{
   const f=harness();mock.post.mockResolvedValueOnce(response(['source-1']));await f.run([f.first]);f.first.stat.mtime++;
   mock.post.mockResolvedValueOnce(response(['source-1']));await f.run([f.third]);expect(f.loaded.manifest.analysis?.evidence.map(x=>x.path)).toEqual([f.third.path]);
 });
 it('reviews 145 nested files automatically across bounded batches and consolidated groups, then refreshes only changed/new files',async()=>{
   const f=harness();
   f.files.clear();
   for(let i=0;i<145;i++){const file=new mock.TFile(folder+'/Topic '+(i%7)+'/Note '+i+'.md','Fictional source '+i);f.files.set(file.path,file);}
   const excluded=new mock.TFile(folder+'/Personnel/Restricted.md','Never transmit this');f.files.set(excluded.path,excluded);
   const eligible=[...f.files.values()].filter(file=>analysisEligible(entry(file),folder));
   const received=new Set<string>();
   mock.post.mockImplementation(async opts=>{
     const payload=JSON.parse(opts.body),data=JSON.parse(payload.input[0].content[0].text);
     expect(payload.model).toBe('gpt-6.3-astra');expect(payload.reasoning.effort).toBe('high');expect(payload.store).toBe(false);
     const raw=data.sources.filter((s:any)=>s.mode==='new source');
     expect(raw.length).toBeLessThanOrEqual(12);
     for(const s of raw){expect(s.path).not.toBe(excluded.path);received.add(s.path);}
     if(data.groups){expect(data.groups.length).toBeGreaterThan(1);expect(data.sources.every((s:any)=>!s.path.includes('Restricted'))).toBe(true);}
     return response(raw.map((s:any)=>s.id),[data.sources[0].id]);
   });
   expect(await f.run(eligible)).toEqual({reviewed:145,used:145,api:true});
   expect(received.size).toBe(145);expect(f.read).toHaveBeenCalledTimes(145);expect(f.loaded.manifest.analysis?.coverage).toEqual({eligible:145,excluded:1});expect(parseHomepage(f.loaded.raw)?.analysis?.evidence.length).toBe(145);expect(f.loaded.raw).toContain('145 of 145 eligible files reviewed');expect(f.loaded.manifest.callout).toBe('Keep my wording');
   const before=mock.post.mock.calls.length;
   const candidates=reviewCandidates([...f.files.values()].map(entry),folder,f.loaded.manifest.analysis);expect(candidates.changed).toHaveLength(0);
   await f.run([]);expect(mock.post).toHaveBeenCalledTimes(before);expect(f.read).toHaveBeenCalledTimes(145);
   const modified=eligible[0];modified.content='Updated fictional evidence';modified.stat={...modified.stat,mtime:11,size:new TextEncoder().encode(modified.content).length};
   const added=new mock.TFile(folder+'/Topic 8/New.md','New synthetic source');f.files.set(added.path,added);
   const changed=reviewCandidates([...f.files.values()].map(entry),folder,f.loaded.manifest.analysis).changed;
   expect(changed.map(e=>e.path).sort()).toEqual([added.path,modified.path].sort());
   received.clear();expect(await f.run([modified,added])).toEqual({reviewed:2,used:146,api:true});expect(received).toEqual(new Set([modified.path,added.path]));expect(f.read).toHaveBeenCalledTimes(147);
 });
 it('automatically splits requests at the byte ceiling and retains the old homepage if a later request fails',async()=>{
   const f=harness();const PDFs=Array.from({length:3},(_,i)=>new mock.TFile(folder+'/Large '+i+'.pdf','x'.repeat(1_500_000)));
   for(const file of PDFs)f.files.set(file.path,file);
   const previous=f.loaded.raw;
   mock.post.mockImplementationOnce(async opts=>{const p=JSON.parse(opts.body),d=JSON.parse(p.input[0].content[0].text);expect(d.sources).toHaveLength(2);return response(d.sources.map((s:any)=>s.id),[d.sources[0].id]);});
   mock.post.mockResolvedValueOnce({status:429,json:{}});
   await expect(f.run(PDFs)).rejects.toThrow('quota');expect(f.loaded.raw).toBe(previous);expect(f.store.save).not.toHaveBeenCalled();
 });
 it('removes deleted-source evidence on refresh without reading unchanged files',async()=>{
   const f=harness();mock.post.mockResolvedValueOnce(response(['source-1']));await f.run([f.first]);
   f.files.delete(f.first.path);
   expect(await f.run([])).toEqual({reviewed:0,used:0,api:false});expect(f.loaded.manifest.analysis).toBeUndefined();expect(mock.post).toHaveBeenCalledTimes(1);
 });

 it('uses the explicit Codex engine with no API key, records its model, and preserves the old homepage on failure',async()=>{
   const f=harness();
   const engine:ReviewEngine={request:vi.fn(async (sources:AnalysisInput[]):Promise<FolderAnalysis>=>({...parseAnalysisResponse(response(sources.filter(s=>s.evidence===undefined).map(s=>s.id),[sources[0].id]).json,sources),model:CODEX_ANALYSIS_MODEL,provider:'codex' as const}))};
   expect(await f.run([f.first],false,engine)).toEqual({reviewed:1,used:1,api:true});
   expect(f.key).not.toHaveBeenCalled();expect(mock.post).not.toHaveBeenCalled();
   expect(f.loaded.manifest.analysis?.provider).toBe('codex');expect(f.loaded.raw).toContain('GPT-6 Astra · Codex plan');expect(parseHomepage(f.loaded.raw)?.analysis?.model).toBe(CODEX_ANALYSIS_MODEL);
   const before=f.loaded.raw;await expect(f.run([f.third],false,{request:async()=>{throw Error('Codex quota reached');}})).rejects.toThrow('Codex quota');
   expect(f.loaded.raw).toBe(before);expect(mock.post).not.toHaveBeenCalled();
 });
 it('retries only the failed Codex batch once, with safe diagnostics, and preserves prior completed batches',async()=>{
   const f=harness();
   f.files.clear();for(let i=0;i<8;i++){const n=new mock.TFile(folder+'/Note '+i+'.md','Fictional '+i);f.files.set(n.path,n);}
   const engine:ReviewEngine={request:vi.fn(async (sources:AnalysisInput[],_title:string,req?:ReturnType<typeof analysisRequest>):Promise<FolderAnalysis>=>{
     const call=vi.mocked(engine.request).mock.calls.length;
     if(call===2)throw new InvalidReviewResult('missing or extra evidence records');
     if(call===3)expect(req?.instructions).toContain('preceding response failed validation');
     return {...parseAnalysisResponse(response(sources.filter(x=>x.evidence===undefined).map(x=>x.id),[sources[0].id]).json,sources),model:CODEX_ANALYSIS_MODEL,provider:'codex'};
   })};
   expect(await f.run([...f.files.values()],false,engine)).toEqual({reviewed:8,used:8,api:true});
   expect(vi.mocked(engine.request).mock.calls.map(([sources])=>sources.filter(x=>x.evidence===undefined).length)).toEqual([6,2,2,0]);
   expect(f.key).not.toHaveBeenCalled();expect(mock.post).not.toHaveBeenCalled();
   const prev=f.loaded.raw;const newFile=new mock.TFile(folder+'/New.md','Synthetic');f.files.set(newFile.path,newFile);
   const rejected=vi.fn(async()=>{throw new InvalidReviewResult('unknown citation ID');});
   await expect(f.run([newFile],false,{request:rejected})).rejects.toThrow('failed validation after one retry');
   expect(rejected).toHaveBeenCalledTimes(2);expect(f.loaded.raw).toBe(prev);
 });
 it('constructs a scoped no-shell subscription invocation and converts only approved attachments to local text',async()=>{
   const args=codexArgs('/tmp/safe','/tmp/safe/schema','/tmp/safe/result');
   expect(args).toContain('gpt-6-astra');expect(args).toContain('forced_login_method="chatgpt"');expect(args).toContain('--ignore-user-config');expect(args).toContain('--ephemeral');expect(args).toContain('shell_tool');expect(args).toContain('view_image');expect(args).not.toContain('--dangerously-bypass-approvals-and-sandbox');
   const attachment:AnalysisInput={id:'source-2',path:folder+'/Approved.pdf',revision:'10:20',digest:hash,file:{filename:'source-2.pdf',data:'data:application/pdf;base64,SECRETBYTES',pdf:true}};
   const extract=vi.fn(async()=> 'Extracted fictional PDF');
   const prompt=await codexPayload([a,attachment],analysisRequest([a,attachment],'Fictional'),extract);
   expect(prompt).toContain('Extracted fictional PDF');expect(prompt).toContain('Local text extraction only');expect(prompt).not.toContain('SECRETBYTES');expect(prompt).toContain(a.text);expect(extract).toHaveBeenCalledTimes(1);
 });

});
