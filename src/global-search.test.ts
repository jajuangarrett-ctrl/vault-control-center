import {describe,it,expect,vi} from "vitest";
vi.mock("obsidian",()=>({App:class{},TFile:class{},TFolder:class{},Platform:{isMobile:false},setIcon:vi.fn()}));
import {rankNamePaths} from "./global-search";
describe("vault-wide name and path search",()=>{
 const entries=[{name:"Career notes.md",path:"Areas/Career/Career notes.md"},{name:"Career",path:"Areas/Career"},{name:"Other.pdf",path:"Other/Career/Other.pdf"},{name:"Archive.md",path:"Areas/Archive.md"}];
 it("ranks exact name before prefixes and ancestor-only matches",()=>expect(rankNamePaths(entries,"career").map(e=>e.name)).toEqual(["Career","Career notes.md","Other.pdf"]));
 it("matches multiple path terms across levels",()=>expect(rankNamePaths(entries,"career other").map(e=>e.name)).toEqual(["Other.pdf"]));
 it("ignores empty queries and does not match content",()=>{expect(rankNamePaths(entries," ")).toEqual([]);expect(rankNamePaths(entries,"unindexed content")).toEqual([]);});
});
