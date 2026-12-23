import { App, TFile, TFolder, type TAbstractFile } from "obsidian";
import { createControlButton, createIcon } from "./dom";

export type NameSearchEntry = { name: string; path: string };
export function rankNamePaths<T extends NameSearchEntry>(entries: T[], raw: string): T[] {
  const query = raw.trim().toLocaleLowerCase();
  if (!query) return [];
  const terms = query.split(/\s+/);
  const matches: { entry: T; rank: number }[] = [];
  for (const entry of entries) {
    const name = entry.name.toLocaleLowerCase();
    const path = entry.path.toLocaleLowerCase();
    if (!terms.every(term => path.includes(term))) continue;
    const rank = name === query ? 0 : name.startsWith(query) ? 1 : name.includes(query) ? 2
      : terms.every(term => name.includes(term)) ? 3 : path.includes(query) ? 4 : 5;
    matches.push({entry, rank});
  }
  return matches.sort((a,b) => a.rank-b.rank || a.entry.name.localeCompare(b.entry.name, undefined, {numeric:true}) ||
    a.entry.path.localeCompare(b.entry.path)).map(m=>m.entry);
}

type Mode = "names" | "omni";
type OmniApi = { search(query:string): Promise<{path:string}[]> };
type Host = { plugins?: {getPlugin(id:string): {api?:OmniApi} | null} };
export function mountGlobalSearch(root: HTMLElement, app: App, visible: (entry:TAbstractFile)=>boolean,
  open: (entry:TFile|TFolder, mode:Mode|null)=>Promise<boolean>): ()=>void {
  const doc=root.ownerDocument, win=doc.defaultView!;
  const rail=root.createDiv({cls:"fjg-vcc-global-search",attr:{"aria-label":"Vault-wide searches"}});
  const fields=rail.createDiv({cls:"fjg-vcc-global-fields"});
  const inputs={} as Record<Mode,HTMLInputElement>;
  const definitions=[["names","folder-search","Search All Folders","Search all file and folder names and paths"],["omni","search","Omnisearch","Search indexed file contents with Omnisearch"]] as const;
  const result=rail.createDiv({cls:"fjg-vcc-global-results"});
  result.hidden=true;
  const head=result.createDiv({cls:"fjg-vcc-global-result-head"});
  const status=head.createEl("span",{attr:{role:"status"}});
  const close=createControlButton(head,{text:"Close",attr:{type:"button","aria-label":"Close search results"}});
  const list=result.createDiv({cls:"fjg-vcc-global-list"});
  let mode:Mode|null=null, timer:number|null=null, generation=0, disposed=false, opening=false;
  let rows:(TFile|TFolder)[]=[];
  let limit=0;
  const clear=()=>{
    generation++;
    if(timer!==null)win.clearTimeout(timer);
    timer=null; result.hidden=true; mode=null; list.empty(); rows=[]; limit=0;
  };
  const choose=async(entry:TFile|TFolder)=>{
    if(opening||disposed)return;
    opening=true;
    try{
      if(visible(entry) && await open(entry,mode)){clear(); for(const input of Object.values(inputs))input.value="";}
      else status.setText("That item is no longer available in Vault Control Center.");
    }catch{status.setText("Could not open that result.");}
    finally{opening=false;}
  };
  const renderRows=()=>{
    const oldMore=list.querySelector(".fjg-vcc-global-more"); oldMore?.remove();
    const next=Math.min(limit+60,rows.length);
    for(const entry of rows.slice(limit,next)){
      const folder=entry instanceof TFolder;
      const row=createControlButton(list,{cls:"fjg-vcc-global-row",attr:{type:"button",title:entry.path,"aria-label":entry.path}});
      row.dataset.path=entry.path; row.dataset.kind=folder?"folder":"file";
      createIcon(row,folder?"folder":"file-text");
      const labels=row.createDiv({cls:"fjg-vcc-global-labels"});
      labels.createEl("strong",{text:entry.name});
      const parts=entry.parent?.path.split("/").filter(Boolean)??[];
      labels.createEl("small",{text:parts.length?(parts.length>2?"… / ":"")+parts.slice(-2).join(" / "):"Vault root",attr:{title:entry.path}});
      row.addEventListener("click",()=>void choose(entry));
    }
    limit=next;
    if(limit<rows.length){
      const more=createControlButton(list,{text:`Show more (${rows.length-limit} remaining)`,cls:"fjg-vcc-global-more",attr:{type:"button"}});
      more.addEventListener("click",renderRows);
    }
  };
  const run=(next:Mode)=>{
    if(disposed)return;
    if(timer!==null)win.clearTimeout(timer);
    mode=next; const id=++generation; const query=inputs[next].value.trim();
    rows=[];limit=0;list.empty();
    if(!query){clear();return;}
    result.hidden=false;status.setText("Searching…");
    timer=win.setTimeout(async()=>{
      try{
        let matches:(TFile|TFolder)[];
        if(next==="names"){
          matches=rankNamePaths(app.vault.getAllLoadedFiles().filter((e):e is TFile|TFolder=>
            (e instanceof TFile||e instanceof TFolder)&&e!==app.vault.getRoot()&&visible(e)),query);
        }else{
          const api=(app as unknown as Host).plugins?.getPlugin("omnisearch")?.api;
          if(!api?.search){if(id===generation)status.setText("Enable Omnisearch in Community plugins to search file contents.");return;}
          const found=await api.search(query),seen=new Set<string>();
          matches=[];
          for(const hit of found){
            const file=app.vault.getAbstractFileByPath(hit.path);
            if(file instanceof TFile&&visible(file)&&!seen.has(file.path)){
              seen.add(file.path); matches.push(file);
            }
          }
        }
        if(disposed||id!==generation||!rail.isConnected)return;
        rows=matches;
        status.setText(`${matches.length} ${next==="names"?"file/folder":"content"} result${matches.length===1?"":"s"}`);
        renderRows();
      }catch{
        if(!disposed&&id===generation)status.setText(next==="omni"?"Omnisearch could not finish. Try again.":"Search could not finish. Try again.");
      }
    },next==="names"?110:220);
  };
  for(const [key,icon,placeholder,label] of definitions){
    const field=fields.createDiv({cls:"fjg-vcc-global-field"});
    createIcon(field,icon);
    const input=field.createEl("input",{attr:{type:"search",placeholder,"aria-label":label,title:label}});
    inputs[key]=input;
    input.addEventListener("input",e=>{if(!(e as InputEvent).isComposing) run(key);});
    input.addEventListener("compositionend",()=>run(key));
    input.addEventListener("focus",()=>{if(input.value.trim())run(key);else clear();});
    input.addEventListener("keydown",e=>{
      if(e.key==="Escape"){e.preventDefault();clear();input.blur();}
      if(e.key==="Enter"){e.preventDefault();list.querySelector<HTMLButtonElement>(".fjg-vcc-global-row")?.click();}
      if(e.key==="ArrowDown"){const first=list.querySelector<HTMLButtonElement>(".fjg-vcc-global-row");if(first){e.preventDefault();first.focus();}}
    });
  }
  result.addEventListener("keydown",e=>{if(e.key==="Escape"){e.preventDefault();const input=mode?inputs[mode]:undefined;clear();input?.blur();}});
  close.addEventListener("click",clear);
  const onOutside=(event:PointerEvent)=>{if(!rail.contains(event.target as Node)) clear();};
  doc.addEventListener("pointerdown",onOutside,true);
  return ()=>{disposed=true;clear();doc.removeEventListener("pointerdown",onOutside,true);};
}
