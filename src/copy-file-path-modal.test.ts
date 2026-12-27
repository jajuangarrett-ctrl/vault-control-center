import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("obsidian",()=>{
 class TFile { constructor(public path:string){} get name(){return this.path.split("/").at(-1)!;} }
 class TFolder { constructor(public path:string){} isRoot(){return !this.path||this.path==="/";} }
 return {FuzzySuggestModal:class {constructor(public app:unknown){} setPlaceholder(){} setInstructions(){}}, TFile,TFolder,Notice:class{},normalizePath:(p:string)=>p};
});
import {TFile,TFolder,type App,type TAbstractFile} from "obsidian";
import {CopyFilePathModal} from "./copy-file-path-modal";
describe("overview copy file path picker",()=>{
 const file=(path:string)=>new (TFile as unknown as new(path:string)=>TFile)(path);
 const folder=(path:string)=>new (TFolder as unknown as new(path:string)=>TFolder)(path);
 let top:TFolder,child:TFile,other:TFile,secret:TFile,scaffold:TFile,files:TFile[],available:Set<TAbstractFile>;
 const copy=vi.fn(async (_file:TFile)=>{});
 const make=()=>new CopyFilePathModal({vault:{getFiles:()=>files}} as unknown as App,top,e=>available.has(e),f=>copy(f));
 beforeEach(()=>{
  top=folder("Projects/Alpha");child=file("Projects/Alpha/Sub/Plan.docx");other=file("Projects/Alpha old/Sub/Plan.docx");secret=file("Projects/Alpha/Secrets/private.md");scaffold=file("Projects/Alpha/_folder-home-summary.json");files=[child,other,secret,scaffold];available=new Set([top,child,other,scaffold]);copy.mockClear();
 });
 it("offers live descendants, including nested files, without prefix siblings or excluded artifacts",()=>{
  const m=make();expect(m.getItems()).toEqual([child]);expect(m.getItemText(child)).toBe(child.path);m.onChooseItem(child);expect(copy).toHaveBeenCalledOnce();
 });
 it("excludes generated Objective and Updates Markdown while retaining actual documents",()=>{
  const objective=file("Projects/Alpha/Alpha - Objective.md");
  const updates=file("Projects/Alpha/Alpha - Updates.md");
  const nested=file("Projects/Alpha/Sub/Sub - UPDATES.MD");
  const regular=file("Projects/Alpha/Sub/Program Updates.md");
  const pdf=file("Projects/Alpha/Sub/Status - Updates.pdf");
  for(const f of [objective,updates,nested,regular,pdf]){files.push(f);available.add(f);}
  const m=make();expect(m.getItems()).toContain(child);expect(m.getItems()).toContain(regular);expect(m.getItems()).toContain(pdf);expect(m.getItems()).not.toContain(objective);expect(m.getItems()).not.toContain(updates);expect(m.getItems()).not.toContain(nested);
  m.onChooseItem(objective);m.onChooseItem(updates);expect(copy).not.toHaveBeenCalled();
 });
 it("does not copy a file moved, removed, or renamed after selecting",()=>{
  const m=make();child.path="Projects/Alpha/Sub/Renamed.docx";m.onChooseItem(child);expect(copy).not.toHaveBeenCalled();expect(m.getItems()).toEqual([]);
 });
 it("refuses a stale folder or wrong file",()=>{
  const m=make();m.onChooseItem(other);available.delete(top);m.onChooseItem(child);expect(copy).not.toHaveBeenCalled();expect(m.getItems()).toEqual([]);
 });
});
