import { fileUri, homeName, homeParent, homepageUri, type SavedHomepage } from './saved-homepage';

export type HomepageAction = {kind:'section';section:string} | {kind:'file';path:string} | {kind:'refresh'|'customize'|'overview'|'analyze'};
export type HomepagePosition = {section:string;top:number;expanded:string[];nav:boolean};
export type HomepageNavigationState = {current:HomepagePosition;past:HomepagePosition[]};
export const folderSection=(m:SavedHomepage,path:string)=>'folder-'+encodeURIComponent(path.slice(m.folder.length+1));
export function sectionFolder(m:SavedHomepage,section:string):string|null {
  return m.entries.find(e=>e.kind==='folder'&&folderSection(m,e.path)===section)?.path??null;
}
export function validSection(m:SavedHomepage,section:string):boolean {
  return ['home','all-files','recent'].includes(section)||sectionFolder(m,section)!==null;
}
export function homepageAction(m:SavedHomepage,href:string):HomepageAction|null {
  if(href.startsWith('#'))return validSection(m,href.slice(1))?{kind:'section',section:href.slice(1)}:null;
  for(const kind of ['refresh','customize','overview','analyze'] as const)if(href===homepageUri(m,kind))return {kind};
  // Equality to a freshly encoded inventory URI rules out extra parameters,
  // duplicate keys, other vaults, outside paths and executable URI schemes.
  const file=m.entries.find(e=>e.kind==='file'&&fileUri(m.vault,e.path)===href);
  return file?{kind:'file',path:file.path}:null;
}
export function homepageBreadcrumbs(m:SavedHomepage,section:string):Array<{label:string;section:string}> {
  const result=[{label:homeName(m.folder),section:'home'}];
  const path=sectionFolder(m,section);
  if(path){let prefix=m.folder;for(const part of path.slice(m.folder.length+1).split('/')){prefix+='/'+part;result.push({label:part,section:folderSection(m,prefix)});}}
  else if(section!=='home')result.push({label:section==='recent'?'Recently updated':'All files',section});
  return result;
}
export function parentSection(m:SavedHomepage,section:string):string|null {
  if(section==='home')return null;
  const path=sectionFolder(m,section);
  return path?(homeParent(path)===m.folder?'all-files':folderSection(m,homeParent(path))):'home';
}
function position(m:SavedHomepage,value:unknown):HomepagePosition {
  const p=value as Partial<HomepagePosition>|null;
  return {section:typeof p?.section==='string'&&validSection(m,p.section)?p.section:'home',
    top:typeof p?.top==='number'&&Number.isFinite(p.top)?Math.min(10_000_000,Math.max(0,p.top)):0,
    expanded:Array.isArray(p?.expanded)?[...new Set(p.expanded.filter((s):s is string=>typeof s==='string'&&sectionFolder(m,s)!==null))].slice(0,100):[],nav:p?.nav===true};
}
export class HomepageNavigation {
  current:HomepagePosition;
  past:HomepagePosition[];
  constructor(readonly manifest:SavedHomepage,state?:unknown){
    const s=state as Partial<HomepageNavigationState>|null;
    this.current=position(manifest,s?.current);
    this.past=Array.isArray(s?.past)?s.past.slice(-32).map(p=>position(manifest,p)):[];
  }
  capture(p:Pick<HomepagePosition,'top'|'expanded'|'nav'>):void {this.current=position(this.manifest,{...this.current,...p});}
  go(section:string):boolean {
    if(!validSection(this.manifest,section)||section===this.current.section)return false;
    this.past.push(structuredClone(this.current));this.past=this.past.slice(-32);
    this.current={...this.current,section,top:0};return true;
  }
  back():boolean {const p=this.past.pop();if(!p)return false;this.current=p;return true;}
  state():HomepageNavigationState {return structuredClone({current:this.current,past:this.past});}
}
