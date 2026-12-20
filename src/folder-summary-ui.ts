import { Modal, Notice, TFile, requestUrl, type App } from "obsidian";
import { isExcludedPath, isSensitivePath } from "./data";
import { createButton, createIcon } from "./dom";
import { SUMMARY_FILE, MAX_BATCH, MAX_NOTE_BYTES, MAX_BATCH_BYTES, RESPONSES_URL,
  stateFrom, mergeSummary, buildSummaryRequest, parseSummaryResponse, type SummaryRecord } from "./folder-summary";

type KeyProvider = {resolveOpenAiApiKey?: () => Promise<string>};
const active = new WeakMap<App,Set<string>>();
const encoder = new TextEncoder();
const stamp = (f:TFile) => f.stat.mtime + ":" + f.stat.size;
type Choice = {file:TFile; path:string; revision:string};
type SummaryResponse = {status:number; json:unknown};
export type SummaryTransport = (options:Parameters<typeof requestUrl>[0]) => Promise<SummaryResponse>;
export function summaryEligible(file: TFile, folder: string): boolean {
  return file.path.startsWith(folder + "/") && file.extension.toLowerCase() === "md" &&
    file.name.toLowerCase() !== "folder home.md" && !isExcludedPath(file.path) && !isSensitivePath(file.path) &&
    !/(?:^|\/)(?:personnel|student records?|disciplinary|evaluations?|case notes?|protected records?|confidential|correspondence)(?:\/|$)|email[_ -]|roster|student list/i.test(file.path) &&
    file.stat.size > 0 && file.stat.size <= MAX_NOTE_BYTES;
}

function summaryPath(folder:string):string { return folder + "/" + SUMMARY_FILE; }
async function saved(app:App, folder:string):Promise<string|null> {
  const entry = app.vault.getAbstractFileByPath(summaryPath(folder));
  if (!entry) return null;
  if (!(entry instanceof TFile) || entry.stat.size > 2_000_000) throw Error("The saved summary file is unavailable. It was not changed.");
  return await app.vault.read(entry);
}
function stillLive(app:App, folder:string, choice:Choice):boolean {
  return choice.file.path === choice.path && app.vault.getFileByPath(choice.path) === choice.file &&
    stamp(choice.file) === choice.revision && summaryEligible(choice.file,folder);
}

async function keyFor(app:App):Promise<string> {
  const manager = (app as App & {plugins?:{getPlugin?: (id:string)=>KeyProvider|null}}).plugins?.getPlugin?.("fjg-task-manager");
  try {
    const key = await manager?.resolveOpenAiApiKey?.();
    if (typeof key === "string" && key.trim()) return key.trim();
  } catch { /* do not surface credential-provider details */ }
  throw Error("Enable FJG Objective Manager with your existing OpenAI connection, then try again.");
}

export async function requestFolderSummary(apiKey:string,sources:{id:string;text:string}[],transport:SummaryTransport=requestUrl) {
  let response:SummaryResponse;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    response = await Promise.race([transport({url:RESPONSES_URL,method:"POST",contentType:"application/json",throw:false,
      headers:{Authorization:"Bearer " + apiKey},body:JSON.stringify(buildSummaryRequest(sources))}),
      new Promise<never>((_,reject) => { timer=setTimeout(() => reject(Error("timeout")),60_000); })]);
  } catch {
    throw Error("Could not reach OpenAI. The previous summary was kept.");
  } finally { if (timer) clearTimeout(timer); }
  if (response.status === 429) throw Error("OpenAI is limiting requests or the project is out of quota. The previous summary was kept.");
  if (response.status === 401 || response.status === 403) throw Error("OpenAI did not accept the existing connection. Check Objective Manager’s OpenAI setup.");
  if (response.status < 200 || response.status >= 300) throw Error("OpenAI could not run the summary. The previous summary was kept.");
  return parseSummaryResponse(response.json,sources);
}

export async function refreshFolderSummary(app:App,folder:string,home:TFile,choices:Choice[],expected:string|null):Promise<number> {
  if (!choices.length || choices.length > MAX_BATCH || new Set(choices.map(c=>c.path)).size !== choices.length) throw Error("Select up to four notes.");
  const locks = active.get(app) ?? new Set<string>();
  active.set(app,locks);
  if (locks.has(folder)) throw Error("A refresh is already running for this folder.");
  locks.add(folder);
  try {
    const valid = () => app.vault.getFileByPath(folder + "/Folder Home.md") === home &&
      app.metadataCache.getFileCache(home)?.frontmatter?.["vcc-folder-home"] === true && choices.every(choice=>stillLive(app,folder,choice));
    const stale = () => Error("The folder, selected notes, or saved summary changed. Close this window and pick your notes again.");
    if (!valid() || await saved(app,folder) !== expected || !valid()) throw stale();
    const state=stateFrom(expected);
    const old=new Map(state.items.map(row=>[row.path,row]));
    if (!globalThis.crypto?.subtle) throw Error("This device cannot check which notes have changed.");
    const summaries:SummaryRecord[]=[];
    const sources:{id:string;text:string;row:SummaryRecord}[]=[];
    let bytes=0;
    for (const choice of choices) {
      if (old.get(choice.path)?.revision === choice.revision) continue;
      const text=await app.vault.read(choice.file);
      const data=encoder.encode(text);
      if (data.length > MAX_NOTE_BYTES || !text.trim()) throw Error("A selected note is empty or too large. No notes were sent.");
      const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",data)),v=>v.toString(16).padStart(2,"0")).join("");
      const previous=old.get(choice.path);
      if (previous?.digest === digest) { summaries.push({...previous,revision:choice.revision}); continue; }
      bytes+=data.length;
      if (bytes > MAX_BATCH_BYTES) throw Error("The selected notes are too large together. Select fewer and try again.");
      sources.push({id:"source-" + (sources.length+1),text,row:{path:choice.path,revision:choice.revision,digest,text:"",reviewed:new Date().toISOString()}});
    }
    if (sources.length) {
      const key=await keyFor(app);
      if (!valid() || await saved(app,folder) !== expected || !valid()) throw stale();
      const result=await requestFolderSummary(key,sources.map(({id,text})=>({id,text})));
      sources.forEach(({id,row})=>summaries.push({...row,text:result.get(id)!}));
    }
    if (summaries.length) {
      if (!valid() || await saved(app,folder) !== expected || !valid()) throw stale();
      const after=mergeSummary(state,summaries,path=>{
        const entry=app.vault.getFileByPath(path);
        return Boolean(entry && summaryEligible(entry,folder));
      });
      const next=JSON.stringify(after,null,2) + "\n";
      if (encoder.encode(next).length > 2_000_000) throw Error("The saved summary reached its size limit. Nothing was overwritten.");
      const file=app.vault.getFileByPath(summaryPath(folder));
      if (file && expected !== null) await app.vault.process(file,current=>{
        if (current !== expected || !valid()) throw stale();
        return next;
      });
      else if (expected === null && !app.vault.getAbstractFileByPath(summaryPath(folder)) && valid()) {
        await app.vault.create(summaryPath(folder),next);
      } else throw stale();
    }
    return sources.length;
  } finally { locks.delete(folder); }
}

export function openFolderSummary(app:App,folder:string,home:TFile,onSaved:()=>void):void {
  new class extends Modal {
    async onOpen() {
      this.titleEl.setText("Refresh Summary");
      this.contentEl.addClass("fjg-vcc-summary-picker");
      const intro=this.contentEl.createEl("p",{text:"Nothing is selected automatically. Select up to four new or changed Markdown notes to send to OpenAI. Only choose material approved for AI use; don’t send student, personnel, or other confidential records."});
      const error=this.contentEl.createEl("p",{attr:{role:"status"}});
      let prior:string|null, manifest;
      try { prior=await saved(app,folder); manifest=stateFrom(prior); }
      catch (e) { error.setText(e instanceof Error?e.message:"Could not load the summary.");return; }
      if (!this.contentEl.isConnected) return;
      const existing=new Map(manifest.items.map(row=>[row.path,row.revision]));
      const candidates=app.vault.getMarkdownFiles().filter(file=>summaryEligible(file,folder) && existing.get(file.path)!==stamp(file)).sort((a,b)=>b.stat.mtime-a.stat.mtime)
        .map(file=>({file,path:file.path,revision:stamp(file)}));
      if (!candidates.length) { intro.setText("No new or changed eligible notes. No OpenAI request was made.");return; }
      const selected=new Map<string,Choice>();
      const filter=this.contentEl.createEl("input",{attr:{type:"search",placeholder:"Find a note…","aria-label":"Filter eligible notes"}});
      const list=this.contentEl.createDiv({cls:"fjg-vcc-summary-list"});
      const controls=this.contentEl.createDiv({cls:"fjg-vcc-summary-controls"});
      const selection=controls.createSpan({attr:{"aria-live":"polite"}});
      let busy=false, limit=35;
      const send=createButton(controls,{label:"Send selected to OpenAI",icon:"sparkles",onClick:async()=>{
        if (!selected.size || busy) return;
        busy=true;
        error.setText("Reviewing selected notes…");
        sync();
        try {
          const count=await refreshFolderSummary(app,folder,home,[...selected.values()],prior);
          this.close();
          onSaved();
          new Notice(count ? "Folder summary updated from " + count + (count===1?" note.":" notes.") : "Those notes were unchanged. No OpenAI request was made.");
        } catch (e) {
          error.setText(e instanceof Error ? e.message : "The previous summary was kept.");
        } finally { busy=false; sync(); }
      }});
      const sync=()=>{
        selection.setText(selected.size + " of " + MAX_BATCH + " selected");
        send.disabled=busy || !selected.size;
        filter.disabled=busy;
        list.querySelectorAll("input").forEach(input=>input.disabled=busy||(!input.checked&&selected.size>=MAX_BATCH));
      };
      const populate=()=>{
        list.empty();
        const q=filter.value.trim().toLowerCase();
        const matches=candidates.filter(choice=>choice.path.slice(folder.length+1).toLowerCase().includes(q));
        for (const choice of matches.slice(0,limit)) {
          const row=list.createEl("label",{cls:"fjg-vcc-summary-choice"});
          const tick=row.createEl("input",{attr:{type:"checkbox"}});
          tick.checked=selected.has(choice.path);
          row.createSpan({text:choice.path.slice(folder.length+1)});
          row.createEl("small",{text:existing.has(choice.path)?"Changed":"Not reviewed"});
          tick.addEventListener("change",()=>{
            if (tick.checked && selected.size < MAX_BATCH) selected.set(choice.path,choice);
            else selected.delete(choice.path);
            tick.checked=selected.has(choice.path);
            sync();
          });
        }
        if (matches.length>limit) createButton(list,{label:"Show more notes",onClick:()=>{limit+=35;populate();}});
        if (!matches.length) list.createEl("p",{text:"No matching notes."});
        sync();
      };
      filter.addEventListener("input",()=>{limit=35;populate();});
      populate();
    }
  }(app).open();
}

export async function renderSavedFolderSummary(app:App,parent:HTMLElement,folder:string,openFile:(path:string)=>void):Promise<void> {
  const state=stateFrom(await saved(app,folder));
  if (!parent.isConnected) return;
  const available=state.items.filter(row=>{
    const file=app.vault.getFileByPath(row.path);
    return Boolean(file && summaryEligible(file,folder));
  }).sort((a,b)=>b.reviewed.localeCompare(a.reviewed));
  if (!available.length) return;
  const summary=parent.createEl("details",{cls:"fjg-vcc-home-callout fjg-vcc-saved-summary",attr:{open:""}});
  const heading=summary.createEl("summary");
  createIcon(heading,"sparkles");
  heading.createSpan({text:"AI Summary · " + available.length + (available.length===1?" note":" notes")});
  const append=(rows:SummaryRecord[],target:HTMLElement)=>{
    for (const row of rows) {
      const el=target.createDiv({cls:"fjg-vcc-summary-update"});
      el.createEl("p",{text:row.text});
      const file=app.vault.getFileByPath(row.path);
      if (!file) continue;
      createButton(el,{label:file.basename,icon:"file-text",onClick:()=>openFile(row.path)});
      if(stamp(file)!==row.revision) el.createEl("small",{text:"Edited since this summary"});
    }
  };
  append(available.slice(0,2),summary);
  if(available.length>2) {
    const older=summary.createEl("details");
    older.createEl("summary",{text:"Earlier summaries"});
    // Keep the home small; render history only when requested.
    older.addEventListener("toggle",()=>{if(older.open&&older.childElementCount===1)append(available.slice(2),older);},{passive:true});
  }
}
