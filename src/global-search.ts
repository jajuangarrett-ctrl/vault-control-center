import { App, TFile, TFolder, type TAbstractFile } from "obsidian";
import { createControlButton, createIcon } from "./dom";
import { readRecentSearches, rememberSearch, recentSearchKey, type SearchMode } from "./recent-search";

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

// Keep the filter private and device-local like search history, independent of Omnisearch.
export const FOLDERS_ONLY_KEY = "fjg-vcc:folders-only-search:v1";
export function searchNameEntries(
  entries: TAbstractFile[], root: TFolder, visible: (entry:TAbstractFile)=>boolean,
  query: string, foldersOnly = false,
): (TFile|TFolder)[] {
  return rankNamePaths(entries.filter((e):e is TFile|TFolder =>
    (e instanceof TFolder || (!foldersOnly && e instanceof TFile)) && e!==root && visible(e)), query);
}
type Mode = SearchMode;
type OmniApi = { search(query:string): Promise<{path:string}[]> };
type Host = { plugins?: {getPlugin(id:string): {api?:OmniApi} | null} };
export function mountGlobalSearch(root: HTMLElement, app: App, visible: (entry:TAbstractFile)=>boolean,
  open: (entry:TFile|TFolder, mode:Mode|null)=>Promise<boolean>): ()=>void {
  const doc=root.ownerDocument, win=doc.defaultView!;
  const rail=root.createDiv({cls:"fjg-vcc-global-search",attr:{"aria-label":"Vault-wide searches"}});
  const fields=rail.createDiv({cls:"fjg-vcc-global-fields"});
  const inputs={} as Record<Mode,HTMLInputElement>;
  let foldersOnly=false;
  try { foldersOnly=app.loadLocalStorage(FOLDERS_ONLY_KEY)===true; } catch {/* default to mixed search */}

  const definitions=[["names","folder-search","Search All Folders","Search all file and folder names and paths"],["omni","search","Omnisearch","Search indexed file contents with Omnisearch"]] as const;
  const result=rail.createDiv({cls:"fjg-vcc-global-results"});
  result.hidden=true;
  const head=result.createDiv({cls:"fjg-vcc-global-result-head"});
  const status=head.createEl("span",{attr:{role:"status"}});
  const headActions=head.createDiv({cls:"fjg-vcc-global-result-actions"});
  const erase=createControlButton(headActions,{text:"Clear history",attr:{type:"button","aria-label":"Clear recent searches"}});
  erase.hidden=true;
  const close=createControlButton(headActions,{text:"Close",attr:{type:"button","aria-label":"Close search results"}});
  const list=result.createDiv({cls:"fjg-vcc-global-list"});
  let mode:Mode|null=null, timer:number|null=null, generation=0, disposed=false, opening=false;
  let rows:(TFile|TFolder)[]=[];
  let limit=0;
  let showingHistory=false, settled:{mode:Mode;query:string}|null=null;
  // Obsidian's vault-scoped local storage deliberately keeps private queries
  // on this device; it does not put them into synced plugin settings.
  const recent=(key:Mode):string[]=>{
    try{return readRecentSearches(app.loadLocalStorage(recentSearchKey(key)));}catch{return [];}
  };
  const remember=(key:Mode,query:string)=>{
    try{app.saveLocalStorage(recentSearchKey(key),rememberSearch(recent(key),query));}catch{/* Search still works if persistence is unavailable. */}
  };
  const commitSettled=()=>{
    if(settled){remember(settled.mode,settled.query);settled=null;}
  };
  const clearDisplay=()=>{
    generation++;
    if(timer!==null)win.clearTimeout(timer);
    timer=null; result.hidden=true; mode=null; list.empty(); rows=[]; limit=0;
    erase.hidden=true; showingHistory=false;
  };
  const clear=()=>{commitSettled();clearDisplay();};
  const choose=async(entry:TFile|TFolder)=>{
    if(opening||disposed)return;
    opening=true;
    // Record the actual query before opening a result can remount the view.
    if(mode)remember(mode,inputs[mode].value);
    settled=null;
    try{
      if(visible(entry) && await open(entry,mode)){clearDisplay(); for(const input of Object.values(inputs))input.value="";}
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
  const history=(next:Mode)=>{
    if(disposed)return;
    commitSettled();clearDisplay();
    mode=next;showingHistory=true;result.hidden=false;
    status.setText("Recently searched");
    const queries=recent(next);
    erase.hidden=queries.length===0;
    if(!queries.length){
      list.createDiv({cls:"fjg-vcc-global-history-empty",text:"Your last five searches will appear here."});
      return;
    }
    for(const query of queries){
      const row=createControlButton(list,{cls:"fjg-vcc-global-history-row",attr:{type:"button","aria-label":`Search again: ${query}`}});
      createIcon(row,"history");
      row.createSpan({text:query,cls:"fjg-vcc-global-history-query"});
      row.addEventListener("click",()=>{
        remember(next,query);
        inputs[next].value=query;
        inputs[next].focus();
        run(next);
      });
    }
  };
  const run=(next:Mode)=>{
    if(disposed)return;
    const query=inputs[next].value.trim();
    if(!query){history(next);return;}
    if(mode!==next)commitSettled();
    else settled=null; // Do not record intermediate keystrokes.
    if(timer!==null)win.clearTimeout(timer);
    mode=next; showingHistory=false;erase.hidden=true;
    const id=++generation;
    rows=[];limit=0;list.empty();
    result.hidden=false;status.setText("Searching…");
    timer=win.setTimeout(async()=>{
      try{
        let matches:(TFile|TFolder)[];
        if(next==="names"){
          matches=searchNameEntries(app.vault.getAllLoadedFiles(),app.vault.getRoot(),visible,query,foldersOnly);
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
        settled={mode:next,query};
        status.setText(`${matches.length} ${next==="names"?(foldersOnly?"folder":"file/folder"):"content"} result${matches.length===1?"":"s"}`);
        renderRows();
      }catch{
        if(!disposed&&id===generation)status.setText(next==="omni"?"Omnisearch could not finish. Try again.":"Search could not finish. Try again.");
      }
    },next==="names"?110:220);
  };
  for(const [key,icon,placeholder,label] of definitions){
    const field=fields.createDiv({cls:"fjg-vcc-global-field",attr:{"data-search-mode":key}});
    createIcon(field,icon);
    const input=field.createEl("input",{attr:{type:"search",placeholder,"aria-label":label,title:label}});
    inputs[key]=input;
    if(key==="names"){
      const toggle=createControlButton(field,{cls:"fjg-vcc-global-folders-toggle",attr:{type:"button","aria-label":"Folders only","aria-pressed":String(foldersOnly)}});
      createIcon(toggle,"folder");
      toggle.createSpan({text:"Folders only",cls:"fjg-vcc-folders-toggle-label"});
      const syncToggle=()=>{
        toggle.setAttribute("aria-pressed",String(foldersOnly));
        toggle.title=foldersOnly?"Folders only · on (click to include files)":"Folders only · off (click to exclude files)";
        input.placeholder=foldersOnly?"Search folders only":placeholder;
        input.setAttribute("aria-label",foldersOnly?"Search folder names and paths":label);
        input.title=foldersOnly?"Search folder names and paths":label;
      };
      syncToggle();
      toggle.addEventListener("click",()=>{
        foldersOnly=!foldersOnly;
        try { app.saveLocalStorage(FOLDERS_ONLY_KEY,foldersOnly); } catch {/* keep the in-memory toggle */}
        syncToggle();
        // Rerun immediately using the same query; the generation guard keeps
        // stale mixed results from appearing when the scope changes.
        if(input.value.trim())run("names");
        else if(mode==="names" && !showingHistory)history("names");
      });
    }
    const recentButton=createControlButton(field,{cls:"fjg-vcc-global-history-button",attr:{type:"button","aria-label":`Recently searched · ${placeholder}`,title:`Recently searched · ${placeholder}`}});
    createIcon(recentButton,"history");
    recentButton.addEventListener("click",()=>history(key));
    input.addEventListener("input",e=>{if(!(e as InputEvent).isComposing) run(key);});
    input.addEventListener("compositionend",()=>run(key));
    input.addEventListener("focus",()=>{if(input.value.trim())run(key);else history(key);});
    input.addEventListener("click",()=>{if(result.hidden||mode!==key){if(input.value.trim())run(key);else history(key);}});
    input.addEventListener("keydown",e=>{
      if(e.key==="Escape"){e.preventDefault();clear();input.blur();}
      if(e.key==="Enter"&&!e.isComposing){e.preventDefault();if(showingHistory)list.querySelector<HTMLButtonElement>(".fjg-vcc-global-history-row")?.click();else{remember(key,input.value);settled=null;list.querySelector<HTMLButtonElement>(".fjg-vcc-global-row")?.click();}}
      if(e.key==="ArrowDown"){const first=list.querySelector<HTMLButtonElement>(".fjg-vcc-global-row,.fjg-vcc-global-history-row");if(first){e.preventDefault();first.focus();}}
    });
  }
  result.addEventListener("keydown",e=>{
    if(e.key==="Escape"){e.preventDefault();const input=mode?inputs[mode]:undefined;clear();input?.blur();}
    if(e.key==="ArrowDown"||e.key==="ArrowUp"){
      const choices=Array.from(list.querySelectorAll<HTMLButtonElement>(".fjg-vcc-global-row,.fjg-vcc-global-history-row"));
      const index=choices.indexOf(doc.activeElement as HTMLButtonElement);
      if(index!==-1){e.preventDefault();const next=index+(e.key==="ArrowDown"?1:-1);if(next<0&&mode)inputs[mode].focus();else choices[Math.min(next,choices.length-1)]?.focus();}
    }
  });
  erase.addEventListener("click",()=>{
    if(!mode||!showingHistory)return;
    const key=mode;
    try{app.saveLocalStorage(recentSearchKey(key),[]);}catch{/* No external state to clear. */}
    history(key);
  });
  close.addEventListener("click",clear);
  const onOutside=(event:PointerEvent)=>{if(!rail.contains(event.target as Node)) clear();};
  doc.addEventListener("pointerdown",onOutside,true);
  return ()=>{disposed=true;clear();doc.removeEventListener("pointerdown",onOutside,true);};
}
