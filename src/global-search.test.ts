import {describe,it,expect,vi} from "vitest";
vi.mock("obsidian",()=>({App:class{},TFile:class{},TFolder:class{},Platform:{isMobile:false},setIcon:vi.fn()}));
import {rankNamePaths} from "./global-search";
describe("vault-wide name and path search",()=>{
 const entries=[{name:"Career notes.md",path:"Areas/Career/Career notes.md"},{name:"Career",path:"Areas/Career"},{name:"Other.pdf",path:"Other/Career/Other.pdf"},{name:"Archive.md",path:"Areas/Archive.md"}];
 it("ranks exact name before prefixes and ancestor-only matches",()=>expect(rankNamePaths(entries,"career").map(e=>e.name)).toEqual(["Career","Career notes.md","Other.pdf"]));
 it("matches multiple path terms across levels",()=>expect(rankNamePaths(entries,"career other").map(e=>e.name)).toEqual(["Other.pdf"]));
 it("ignores empty queries and does not match content",()=>{expect(rankNamePaths(entries," ")).toEqual([]);expect(rankNamePaths(entries,"unindexed content")).toEqual([]);});
});

import {TFile,TFolder} from "obsidian";
import {searchNameEntries} from "./global-search";
describe("folders-only name search",()=>{
 const make=<T extends object>(entry:T,name:string,path:string)=>Object.assign(entry,{name,path});
 const root=make(new TFolder(),"","/");
 const folder=make(new TFolder(),"Career","Areas/Career");
 const nested=make(new TFolder(),"Career Planning","Other/Career Planning");
 const file=make(new TFile(),"Career.md","Areas/Career.md");
 const descendant=make(new TFile(),"Budget.pdf","Areas/Career/Budget.pdf");
 const excluded=make(new TFolder(),"Career Hidden","Areas/Career Hidden");
 const entries=[root,folder,nested,file,descendant,excluded];
 const visible=(e:unknown)=>e!==excluded;
 it("filters files before ranking and keeps matching nested folder paths",()=>{
  expect(searchNameEntries(entries,root,visible,"career",true)).toEqual([folder,nested]);
 });
 it("includes files again by default, preserving visible scope",()=>{
  expect(searchNameEntries(entries,root,visible,"career").map(e=>e.path)).toEqual([folder.path,nested.path,file.path,descendant.path]);
 });
 it("does not include empty query, root, or a matching hidden folder",()=>{
  expect(searchNameEntries(entries,root,visible," ",true)).toEqual([]);
  expect(searchNameEntries(entries,root,visible,"hidden",true)).toEqual([]);
 });
});
