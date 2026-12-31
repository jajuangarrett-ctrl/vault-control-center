import { TFile, TFolder, type App } from 'obsidian';
import { isOfficeLockFile, isSensitivePath } from './data';
import { HOME_LIMIT, HOME_MARKER, changedEntries, fileChanges, appendFileChanges, changeCount, homeChild, homeName, homeParent, parseHomepage, renderHomepage, safeHomePath, validateHomepage, type HomeEntry, type SavedHomepage } from './saved-homepage';

export type LoadedHomepage = { file: TFile; raw: string; manifest: SavedHomepage };
export function eligibleHomePath(path: string): boolean {
  return safeHomePath(path) && !isOfficeLockFile(path) && !isSensitivePath(path) && !path.split('/').some(p=>/^(node_modules|vendor|dist|build|coverage)$/i.test(p));
}
export class HomepageStore {
  private cache = new Map<string,{stamp:string; value:LoadedHomepage|null}>();
  private locks = new Set<string>();
  private renames = new Map<string,string>();
  constructor(readonly app: App) {}
  recordRename(path:string, old:string):void { this.cache.clear(); this.renames.set(old,path); }
  invalidate():void { this.cache.clear(); }
  folder(path:string):TFolder {
    const f=this.app.vault.getAbstractFileByPath(path);
    if (!eligibleHomePath(path) || !(f instanceof TFolder) || f.path!==path) throw Error('The source folder is missing, renamed or unavailable. Restore its location before refreshing.');
    return f;
  }
  inventory(folder:string, page:string):HomeEntry[] {
    const entries:HomeEntry[]=[];
    const walk=(f:TFolder) => {
      for(const e of f.children) {
        if(e.path===page || !eligibleHomePath(e.path)) continue;
        if(e instanceof TFolder) { entries.push({path:e.path,kind:'folder',mtime:0,size:0}); walk(e); }
        else if(e instanceof TFile) entries.push({path:e.path,kind:'file',mtime:e.stat.mtime,size:e.stat.size});
        if(entries.length>6000) throw Error('This folder exceeds 6,000 entries. Choose a smaller folder.');
      }
    };
    walk(this.folder(folder));
    return entries.sort((a,b)=>a.path.localeCompare(b.path));
  }
  async read(page:string):Promise<LoadedHomepage> {
    if (!eligibleHomePath(page)) throw Error('Invalid homepage path.');
    const file=this.app.vault.getAbstractFileByPath(page);
    if(!(file instanceof TFile) || file.path!==page || file.stat.size>HOME_LIMIT) throw Error('The homepage is missing or unavailable. It will not be recreated automatically.');
    const raw=await this.app.vault.read(file), manifest=parseHomepage(raw);
    if(!manifest) throw Error('This file is not a VCC homepage. It was left unchanged.');
    if(manifest.page!==page || manifest.folder!==homeParent(page)) throw Error('This homepage was moved or renamed. Restore its original location, or create a new homepage with a different filename. Nothing was overwritten.');
    this.folder(manifest.folder);
    if(this.app.vault.getAbstractFileByPath(page)!==file || file.path!==page) throw Error('The homepage moved while it was being read. Try again.');
    return {file,raw,manifest};
  }
  async find(folder:string):Promise<LoadedHomepage|null> {
    const f=this.folder(folder);
    const candidates=f.children.filter((e):e is TFile=>e instanceof TFile && /^html?$/i.test(e.extension)).sort((a,b)=>a.path.localeCompare(b.path));
    const stamp=JSON.stringify(candidates.map(e=>[e.path,e.stat.mtime,e.stat.size]));
    const cached=this.cache.get(folder);
    if(cached?.stamp===stamp) return cached.value;
    let found:LoadedHomepage|null=null;
    for(const file of candidates) {
      if(file.stat.size>HOME_LIMIT) continue;
      const raw=await this.app.vault.read(file);
      if(!raw.startsWith(HOME_MARKER)) continue;
      const value=await this.read(file.path);
      if(found) throw Error('More than one homepage or a conflict copy exists here. Resolve the duplicate in Obsidian before refreshing.');
      found=value;
    }
    this.cache.set(folder,{stamp,value:found});
    return found;
  }
  fresh(folder:string,filename?:string):SavedHomepage {
    this.folder(folder);
    const page=folder+'/'+(filename??homeName(folder)+' Home.html');
    if(!safeHomePath(page) || homeParent(page)!==folder || !page.endsWith('.html')) throw Error('Use a simple .html filename inside this folder.');
    const entries=this.inventory(folder,page);
    return {format:'vcc-folder-homepage/1',id:crypto.randomUUID(),folder,page,vault:this.app.vault.getName(),
      title:homeName(folder).replace(/-/g,' '),intro:'Program workspace · Saved local homepage',callout:'Jump into the resources you use most often.',
      defaultView:'live',documents:[],folders:entries.filter(e=>e.kind==='folder' && homeParent(e.path)===folder).slice(0,6).map(e=>({path:e.path,label:homeName(e.path),description:''})),
      sections:['documents','folders','recent'],entries,generated:new Date().toISOString(),revision:1};
  }
  private reconcile(m:SavedHomepage):SavedHomepage {
    const remap=(path:string) => {
      for(const [old,next] of this.renames) if(path===old || path.startsWith(old+'/')) {
        const target=next+path.slice(old.length);
        if(homeChild(target,m.folder) && eligibleHomePath(target) && !this.app.vault.getAbstractFileByPath(path) && this.app.vault.getAbstractFileByPath(target)) return target;
      }
      return path;
    };
    return {...m,documents:m.documents.map(p=>({...p,path:remap(p.path)})),folders:m.folders.map(p=>({...p,path:remap(p.path)}))};
  }
  async save(draft:SavedHomepage, expected:LoadedHomepage|null, expectedInventory?:string, mode?:"refresh"|"review"):Promise<{loaded:LoadedHomepage; unchanged:boolean; changes:ReturnType<typeof changedEntries>}> {
    const folder=this.folder(draft.folder);
    if(this.locks.has(draft.folder)) throw Error('This homepage is already being updated. Wait for it to finish.');
    this.locks.add(draft.folder);
    try {
      validateHomepage(draft);
      this.invalidate();
      const actual=await this.find(draft.folder);
      if(expected ? !actual || actual.raw!==expected.raw || actual.file!==expected.file || draft.id!==expected.manifest.id || draft.page!==expected.manifest.page : actual!==null) throw Error('The saved homepage changed or already exists. Close Customize and reopen it before saving.');
      if(!expected && this.app.vault.getAbstractFileByPath(draft.page)) throw Error('That filename already exists. Choose a different filename; existing files are never replaced.');
      const entries=this.inventory(draft.folder,draft.page), inventoryStamp=JSON.stringify(entries);
      if(expectedInventory!==undefined && inventoryStamp!==expectedInventory) throw Error("The folder changed during analysis. Nothing was overwritten.");
      const changes=changedEntries(expected?.manifest.entries??[],entries);
      const next=this.reconcile({...draft,entries,vault:this.app.vault.getName(),visualTemplate:'editorial-v1'});
      const at=new Date().toISOString();
      // Track successful explicit refreshes, including zero-change runs; never update on open.
      if(!expected||mode)next.lastRefresh=at;
      if(mode==='review')next.lastReviewRun=at;
      if(expected){
        const run=fileChanges(expected.manifest.entries,entries,at);
        if(changeCount(run))next.fileChanges=appendFileChanges(expected.manifest.fileChanges??[],run);
      }

      if(expected && JSON.stringify({...next,generated:'',revision:0})===JSON.stringify({...expected.manifest,generated:'',revision:0})) return {loaded:expected,unchanged:true,changes};
      next.generated=at; next.revision=(expected?.manifest.revision??0)+1;
      validateHomepage(next);
      const raw=renderHomepage(next);
      if(new TextEncoder().encode(raw).length>HOME_LIMIT) throw Error('This homepage is too large. Choose a smaller folder.');
      const live=()=>this.app.vault.getAbstractFileByPath(next.folder)===folder && folder.path===next.folder && JSON.stringify(this.inventory(next.folder,next.page))===inventoryStamp;
      if(!live()) throw Error('The folder changed during refresh. Try again.');
      let file:TFile;
      if(expected) {
        file=expected.file;
        await this.app.vault.process(file,current=>{
          if(current!==expected.raw || this.app.vault.getAbstractFileByPath(next.page)!==file || file.path!==next.page || !live()) throw Error('The homepage or folder changed during refresh. Nothing was overwritten; reopen it and try again.');
          return raw;
        });
      } else { file=await this.app.vault.create(next.page,raw); }
      this.invalidate();
      return {loaded:{file,raw,manifest:next},unchanged:false,changes};
    } finally { this.locks.delete(draft.folder); }
  }
}
