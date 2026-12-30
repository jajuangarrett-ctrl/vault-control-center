import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { App } from 'obsidian';
vi.mock('obsidian',()=>({TFile:class{path='';name='';extension='';stat={mtime:1,size:0};},TFolder:class{path='';children:unknown[]=[];}}));
import { TFile, TFolder } from 'obsidian';
import { HomepageStore } from './saved-homepage-store';
import { parseHomepage } from './saved-homepage';

function fixture(){
  const items=new Map<string,TFile|TFolder>(),texts=new Map<string,string>();let clock=10;
  const folder=(path:string)=>{const f=new TFolder();f.path=path;f.children=[];items.set(path,f);const parent=items.get(path.slice(0,path.lastIndexOf('/')));if(parent instanceof TFolder)parent.children.push(f);return f;};
  folder('Programs');const root=folder('Programs/Example');folder('Programs/Example/Forms');
  const add=(path:string,raw:string)=>{if(items.has(path))throw Error('exists');const f=new TFile();f.path=path;f.name=path.split('/').pop()!;f.extension=f.name.split('.').pop()!;f.stat={mtime:++clock,size:raw.length,ctime:clock};items.set(path,f);texts.set(path,raw);(items.get(path.slice(0,path.lastIndexOf('/'))) as TFolder).children.push(f);return f;};
  const edit=(file:TFile,raw:string)=>{texts.set(file.path,raw);file.stat={...file.stat,mtime:++clock,size:raw.length};};
  const read=vi.fn(async(file:TFile)=>texts.get(file.path)!);
  const create=vi.fn(async(path:string,raw:string)=>add(path,raw));
  let beforeProcess:()=>void=()=>{};
  const process=vi.fn(async(file:TFile,fn:(raw:string)=>string)=>{beforeProcess();const next=fn(texts.get(file.path)!);edit(file,next);return next;});
  const app={vault:{getAbstractFileByPath:(path:string)=>items.get(path)??null,getName:()=> 'Fixture Vault',read,create,process}} as unknown as App;
  const store=new HomepageStore(app);add('Programs/Example/Root.md','# Root');add('Programs/Example/Forms/Guide.md','# Guide');
  return {app,store,items,texts,root,add,edit,read,create,process,setBeforeProcess:(f:()=>void)=>beforeProcess=f};
}
describe('saved homepage writes',()=>{
  it('creates only the requested page, embeds preferences and makes unchanged refresh a no-op',async()=>{
    const f=fixture(),draft=f.store.fresh(f.root.path);draft.documents=[{path:'Programs/Example/Root.md',label:'My wording',description:'Keep this'}];
    const result=await f.store.save(draft,null);expect(f.create).toHaveBeenCalledTimes(1);expect(result.loaded.manifest.defaultView).toBe('live');
    expect(parseHomepage(result.loaded.raw)?.documents).toEqual(draft.documents);
    expect((await f.store.save(result.loaded.manifest,result.loaded)).unchanged).toBe(true);expect(f.process).not.toHaveBeenCalled();
  });
  it('records a successful refresh even with no file changes and keeps review timestamps separate',async()=>{
    const f=fixture();vi.useFakeTimers();
    try{
      vi.setSystemTime(new Date('2026-12-30T20:00:00Z'));const initial=(await f.store.save(f.store.fresh(f.root.path),null)).loaded;
      vi.setSystemTime(new Date('2026-12-30T20:10:00Z'));const review=(await f.store.save(initial.manifest,initial,undefined,'review')).loaded;
      expect(review.manifest.lastRefresh).toBe('2026-12-30T20:10:00.000Z');expect(review.manifest.lastReviewRun).toBe(review.manifest.lastRefresh);
      vi.setSystemTime(new Date('2026-12-30T20:11:00Z'));const again=(await f.store.save(review.manifest,review,undefined,'refresh')).loaded;
      expect(again.manifest.lastRefresh).toBe('2026-12-30T20:11:00.000Z');expect(again.manifest.lastReviewRun).toBe(review.manifest.lastReviewRun);
      expect(again.raw).toContain('Last dashboard refresh');expect(again.raw).toContain('Last AI review run');
      const saved=(await f.store.save({...again.manifest,title:'Edited title'},again)).loaded;
      expect(saved.manifest.lastRefresh).toBe(again.manifest.lastRefresh);
      expect(parseHomepage(saved.raw)?.lastReviewRun).toBe(review.manifest.lastReviewRun);
    }finally{vi.useRealTimers();}
  });
  it('persists recorded added, modified, and removed names across refreshes and never makes a removed link clickable',async()=>{
    const f=fixture(),first=(await f.store.save(f.store.fresh(f.root.path),null)).loaded;
    const root=f.items.get('Programs/Example/Root.md') as TFile,guide=f.items.get('Programs/Example/Forms/Guide.md') as TFile;
    f.edit(root,'# Root updated');f.items.delete(guide.path);const parent=f.items.get('Programs/Example/Forms') as TFolder;parent.children=parent.children.filter(x=>x!==guide);
    f.add('Programs/Example/New.md','# New');
    const next=(await f.store.save(first.manifest,first,undefined,'refresh')).loaded;
    expect(next.manifest.fileChanges?.[0]).toEqual({at:next.manifest.lastRefresh,added:['Programs/Example/New.md'],modified:[root.path],removed:[guide.path]});
    expect(next.raw).toContain('−1 removed');expect(next.raw).toContain('Forms/Guide.md');expect(next.raw).not.toContain('file=Programs%2FExample%2FForms%2FGuide.md');
    const again=(await f.store.save(next.manifest,next,undefined,'review')).loaded;
    expect(parseHomepage(again.raw)?.fileChanges).toEqual(next.manifest.fileChanges);
    const before=f.texts.get(again.file.path);f.setBeforeProcess(()=>{throw Error('Write failed');});
    await expect(f.store.save({...again.manifest,title:'Not saved'},again,undefined,'review')).rejects.toThrow('Write failed');
    expect(f.texts.get(again.file.path)).toBe(before);
  });
  it('blocks collisions with ordinary HTML and leaves it untouched',async()=>{
    const f=fixture();f.add('Programs/Example/Example Home.html','original');
    await expect(f.store.save(f.store.fresh(f.root.path),null)).rejects.toThrow(/filename already exists/);expect(f.texts.get('Programs/Example/Example Home.html')).toBe('original');
  });
  it('refreshes metadata without reading source document bodies; keeps pins and custom words',async()=>{
    const f=fixture(),draft=f.store.fresh(f.root.path);draft.callout='Manual introduction';draft.documents=[{path:'Programs/Example/Root.md',label:'Pin',description:'Keep'}];
    const first=(await f.store.save(draft,null)).loaded;f.add('Programs/Example/New.md','# New');f.read.mockClear();
    const next=await f.store.save(first.manifest,first);expect(next.changes.added).toBe(1);expect(next.loaded.manifest.documents).toEqual(draft.documents);expect(next.loaded.manifest.callout).toBe(draft.callout);
    expect(f.read.mock.calls.every(([file])=>file.extension==='html')).toBe(true);
  });
  it('rejects a stale Customize snapshot and an edit immediately before atomic replace',async()=>{
    const f=fixture(),first=(await f.store.save(f.store.fresh(f.root.path),null)).loaded;
    const second=(await f.store.save({...first.manifest,title:'Second'},first)).loaded;
    await expect(f.store.save({...first.manifest,title:'Stale'},first)).rejects.toThrow(/changed/);
    f.setBeforeProcess(()=>f.edit(second.file,second.raw+'external edit'));
    await expect(f.store.save({...second.manifest,title:'Third'},second)).rejects.toThrow(/changed/);
    expect(f.texts.get(second.file.path)).toBe(second.raw+'external edit');
  });
  it('rejects duplicate conflict copies, renamed pages and deleted pages',async()=>{
    const f=fixture(),first=(await f.store.save(f.store.fresh(f.root.path),null)).loaded;
    f.add('Programs/Example/Example Home conflict.html',first.raw);f.store.invalidate();await expect(f.store.find(f.root.path)).rejects.toThrow(/moved or renamed/);
    f.items.delete(first.file.path);await expect(f.store.read(first.file.path)).rejects.toThrow(/missing/);
  });
  it('pauses on a missing or replaced root folder',async()=>{
    const f=fixture(),first=(await f.store.save(f.store.fresh(f.root.path),null)).loaded;f.items.delete(f.root.path);
    await expect(f.store.save(first.manifest,first)).rejects.toThrow(/source folder is missing/);
  });
  it('keeps deleted pins in place and follows a verified in-session rename',async()=>{
    const f=fixture(),draft=f.store.fresh(f.root.path);draft.documents=[{path:'Programs/Example/Root.md',label:'Custom pin',description:'Keep'}];
    const first=(await f.store.save(draft,null)).loaded;const old=f.items.get(draft.documents[0].path) as TFile;
    f.items.delete(old.path);const oldPath=old.path;old.path='Programs/Example/Renamed.md';old.name='Renamed.md';f.items.set(old.path,old);f.store.recordRename(old.path,oldPath);
    const next=(await f.store.save(first.manifest,first)).loaded;expect(next.manifest.documents[0]).toEqual({...draft.documents[0],path:old.path});
    f.root.children=f.root.children.filter(e=>e!==old);f.items.delete(old.path);
    const deleted=await f.store.save(next.manifest,next);expect(deleted.loaded.manifest.documents[0].path).toBe(old.path);
  });
  it('blocks repeat writes while one save is in flight',async()=>{
    const f=fixture(),draft=f.store.fresh(f.root.path);let release!:()=>void;
    f.read.mockImplementationOnce(()=>new Promise<string>(r=>{release=()=>r('original');}));f.add('Programs/Example/index.html','original');
    const first=f.store.save(draft,null);await expect(f.store.save(draft,null)).rejects.toThrow(/already being updated/);release();await first;expect(f.create).toHaveBeenCalledTimes(1);
  });
  it('excludes hidden, system and credential filenames',()=>{
    const f=fixture();f.add('Programs/Example/secrets.txt','secret');f.add('Programs/Example/.hidden.md','hidden');f.add('Programs/Example/~$Revised.docx','lock');f.add('Programs/Example/Revised.docx','real');
    const paths=f.store.fresh(f.root.path).entries.map(e=>e.path); expect(paths).not.toContain('Programs/Example/secrets.txt');expect(paths).not.toContain('Programs/Example/~$Revised.docx');expect(paths).toContain('Programs/Example/Revised.docx');
  });
});
