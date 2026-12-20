import {beforeEach, expect, it, vi} from "vitest";

const { MockFile, post } = vi.hoisted(() => ({
  MockFile: class MockFile {
    readonly name: string;
    readonly extension: string;
    stat:{size:number;mtime:number};
    constructor(public path:string,public content:string,mtime=123) {
      this.name=path.split("/").pop()!;
      this.extension=this.name.split(".").pop()!;
      this.stat={size:content.length,mtime};
    }
  },
  post:vi.fn(),
}));
vi.mock("obsidian",()=>({ TFile:MockFile,Modal:class {},Notice:class {},requestUrl:post,Platform:{},setIcon:vi.fn() }));
vi.mock("./data",()=>({isExcludedPath:(p:string)=>p.includes("/."),isSensitivePath:(p:string)=>p.includes("/credentials")}));
import type {App,TFile} from "obsidian";
import { refreshFolderSummary,requestFolderSummary,summaryEligible } from "./folder-summary-ui";
import { stateFrom,RESPONSES_URL } from "./folder-summary";

const folder="Pilot";
const response=(...rows:Array<{id:string;summary:string}>)=>({status:200,json:{status:"completed",output:[
  {type:"reasoning"},{type:"message",content:[{type:"output_text",text:JSON.stringify({updates:rows})}]}
]}});
function fixture(){
  const home=new MockFile("Pilot/Folder Home.md","# Demo");
  const first=new MockFile("Pilot/Selected.md","Synthetic selected note.");
  const second=new MockFile("Pilot/Not selected.md","Do not send this.");
  const outside=new MockFile("Other/Outside.md","Out of scope.");
  const files=new Map([home,first,second,outside].map(file=>[file.path,file]));
  const read=vi.fn(async (file:InstanceType<typeof MockFile>)=>file.content);
  const key=vi.fn(async()=>"fake-key-for-unit-test");
  const app={vault:{
    getAbstractFileByPath:(path:string)=>files.get(path)??null,
    getFileByPath:(path:string)=>files.get(path)??null,
    read,
    create:async(path:string,content:string)=>{
      if (files.has(path)) throw Error("Collision");
      const f=new MockFile(path,content); files.set(path,f); return f;
    },
    process:async(file:InstanceType<typeof MockFile>,cb:(raw:string)=>string)=>{file.content=cb(file.content);return file.content;},
  },metadataCache:{getFileCache:()=>({frontmatter:{"vcc-folder-home":true}})},plugins:{getPlugin:()=>({resolveOpenAiApiKey:key})}};
  const run=(files:InstanceType<typeof MockFile>[],expected:string|null=null)=>refreshFolderSummary(app as unknown as App,folder,home as unknown as TFile,
    files.map(file=>({file:file as unknown as TFile,path:file.path,revision:file.stat.mtime+":"+file.stat.size})),expected);
  const summary=()=>files.get("Pilot/_folder-home-summary.json")?.content;
  return {files,home,first,second,outside,read,key,run,summary};
}
beforeEach(()=>post.mockReset());

it("posts only selected bodies, with storage disabled, and stably maps validated results to local paths",async()=>{
  const f=fixture();
  post.mockResolvedValue(response({id:"source-1",summary:"The first note is now ready."}));
  expect(await f.run([f.first])).toBe(1);
  expect(f.read.mock.calls.map(([file])=>file.path)).toEqual([f.first.path]);
  const args=post.mock.calls[0][0], payload=JSON.parse(args.body);
  expect(args.url).toBe(RESPONSES_URL);
  expect(payload.store).toBe(false);
  expect(JSON.parse(payload.input)).toEqual([{id:"source-1",text:f.first.content}]);
  expect(JSON.stringify(payload)).not.toContain("Not selected");
  expect(stateFrom(f.summary()!).items[0]).toMatchObject({path:f.first.path,text:"The first note is now ready."});
});

it("skips unchanged contents, preserves earlier summaries, and only sends a changed selection",async()=>{
  const f=fixture();
  post.mockResolvedValueOnce(response({id:"source-1",summary:"Earlier result."}));
  await f.run([f.first]);
  expect(await f.run([f.first],f.summary()!)).toBe(0);
  f.first.stat.mtime+=100;
  expect(await f.run([f.first],f.summary()!)).toBe(0);
  expect(post).toHaveBeenCalledTimes(1);
  post.mockResolvedValueOnce(response({id:"source-1",summary:"Second result."}));
  expect(await f.run([f.second],f.summary()!)).toBe(1);
  expect(stateFrom(f.summary()!).items.map(row=>row.text)).toEqual(["Earlier result.","Second result."]);
  f.first.content="An edited synthetic note.";
  f.first.stat={mtime:700,size:f.first.content.length};
  post.mockResolvedValueOnce(response({id:"source-1",summary:"Edited result."}));
  await f.run([f.first],f.summary()!);
  expect(JSON.parse(JSON.parse(post.mock.calls[2][0].body).input)).toEqual([{id:"source-1",text:"An edited synthetic note."}]);
  expect(stateFrom(f.summary()!).items.map(row=>row.text)).toEqual(["Edited result.","Second result."]);
});

it("blocks stale, outside, and clearly sensitive sources before reading anything or asking for credentials",async()=>{
  const f=fixture();
  const sensitive=new MockFile("Pilot/Personnel/Staff.md","Out of scope.");
  for (const item of [f.outside,sensitive,f.home]) {
    expect(summaryEligible(item as unknown as TFile,folder)).toBe(false);
    await expect(f.run([item])).rejects.toThrow();
  }
  expect(f.read).not.toHaveBeenCalled();
  expect(f.key).not.toHaveBeenCalled();
  expect(post).not.toHaveBeenCalled();
});

it("keeps prior results on rate limit, fabricated source, and concurrent file changes",async()=>{
  const f=fixture();
  post.mockResolvedValueOnce(response({id:"source-1",summary:"Saved."}));
  await f.run([f.first]);
  const before=f.summary()!;
  post.mockResolvedValueOnce({status:429,json:{}});
  await expect(f.run([f.second],before)).rejects.toThrow("quota");
  post.mockResolvedValueOnce(response({id:"made-up",summary:"Bad."}));
  await expect(f.run([f.second],before)).rejects.toThrow("complete summary");
  post.mockImplementationOnce(async()=>{f.second.stat.mtime++;return response({id:"source-1",summary:"Stale."});});
  await expect(f.run([f.second],before)).rejects.toThrow("changed");
  expect(f.summary()).toBe(before);
});

it("does not retry or report success if OpenAI refuses",async()=>{
  post.mockResolvedValue({status:200,json:{status:"completed",output:[{type:"message",content:[{type:"refusal"}]}]}});
  await expect(requestFolderSummary("fake-key",[{id:"source-1",text:"Dummy"}])).rejects.toThrow("complete summary");
  expect(post).toHaveBeenCalledTimes(1);
});
