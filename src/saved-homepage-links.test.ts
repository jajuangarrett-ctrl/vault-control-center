import { describe, expect, it, vi } from 'vitest';
vi.mock('obsidian',()=>({TFile:class{},TFolder:class{},Modal:class{},SuggestModal:class{},ItemView:class{},Notice:class{},setIcon:()=>{}}));
import { TFile } from 'obsidian';
import { HomepageController } from './saved-homepage-ui';
import { fileUri, homepageUri } from './saved-homepage';
import { fixture } from '../tests/saved-homepage-fixture';
import type VaultControlCenterPlugin from './plugin';
function setup(){
  const manifest=fixture(),file=Object.assign(new TFile(),{path:manifest.entries[0].path});
  const openFile=vi.fn(async()=>{}),leaf={openFile,getViewState:()=>({})},getLeaf=vi.fn(()=>leaf);
  const previewHomepageFile=vi.fn(async()=>true),source={inline:false,back:vi.fn(async()=>{})};
  const plugin={previewHomepageFile,app:{vault:{getName:()=>manifest.vault,getAbstractFileByPath:(p:string)=>p===file.path?file:null},workspace:{getLeaf,iterateAllLeaves:(fn:any)=>fn(leaf),revealLeaf:async()=>{}}}} as unknown as VaultControlCenterPlugin;
  const controller=new HomepageController(plugin),loaded={manifest,file,raw:'fixture'};
  return {controller,loaded,openFile,getLeaf,file,source,previewHomepageFile};
}
describe('homepage link boundary',()=>{
  it('opens only an inventory file in the current vault',async()=>{
    const f=setup();await f.controller.handleLink(fileUri(f.loaded.manifest.vault,f.file.path),f.loaded,f.source);
    expect(f.previewHomepageFile).toHaveBeenCalledWith(f.file,f.source);
    expect(f.getLeaf).not.toHaveBeenCalled();expect(f.openFile).not.toHaveBeenCalled();
  });
  it('rejects a moved inventory file and noncanonical link before entering VCC',async()=>{
    const f=setup(),uri=fileUri(f.loaded.manifest.vault,f.file.path);
    await f.controller.handleLink(uri.replace('%20','+'),f.loaded,f.source);
    f.file.path='Elsewhere/Moved.md';
    await f.controller.handleLink(uri,f.loaded,f.source);
    expect(f.previewHomepageFile).not.toHaveBeenCalled();
    expect(f.openFile).not.toHaveBeenCalled();
  });
  it.each(['javascript:alert(1)','https://example.test','obsidian://open?vault=Other&file=Programs%2FExample%2FRoot%20note.md','obsidian://open?vault=Fixture%20Vault&file=Outside%2Ffile.md','obsidian://open?vault=Fixture%20Vault&file=Programs%2FExample%2FRoot%20note.md&command=delete','obsidian://open?vault=Fixture%20Vault&file=Programs%2FExample%2FRoot%20note.md&file=Outside.md','obsidian://advanced-uri?command=anything'])('blocks %s',async href=>{
    const f=setup();await f.controller.handleLink(href,f.loaded,f.source);expect(f.previewHomepageFile).not.toHaveBeenCalled();expect(f.getLeaf).not.toHaveBeenCalled();
  });
  it('routes Refresh only for the exact generated homepage link',async()=>{
    const f=setup(),refresh=vi.spyOn(f.controller,'refresh').mockResolvedValue();
    const uri=homepageUri(f.loaded.manifest,'refresh');await f.controller.handleLink(uri+'&command=other',f.loaded,f.source);expect(refresh).not.toHaveBeenCalled();
    await f.controller.handleLink(uri,f.loaded,f.source);expect(refresh).toHaveBeenCalledWith(f.loaded);
  });
  it('rejects external protocol requests with wrong vault or extra arguments before reading files',async()=>{
    const f=setup(),read=vi.spyOn(f.controller.store,'read');
    await f.controller.protocol({vault:'Other',page:f.loaded.manifest.page,id:f.loaded.manifest.id,do:'refresh'});
    await f.controller.protocol({vault:f.loaded.manifest.vault,page:f.loaded.manifest.page,id:f.loaded.manifest.id,do:'refresh',command:'x'});
    expect(read).not.toHaveBeenCalled();
  });
});
describe('homepage Shift-click splits',()=>{
  function splitFixture(){
    const f=setup(),workspace=(f.controller.plugin.app as any).workspace,root={};
    const pane=(left:number,right:number)=>{
      const state={type:'empty',state:{file:undefined as string|undefined},pinned:false};
      const leaf:any={getRoot:()=>root,view:{containerEl:{getBoundingClientRect:()=>({left,right,width:right-left})}},getViewState:()=>state,openFile:vi.fn(async(file:TFile)=>{state.type='markdown';state.state.file=file.path;}),detach:vi.fn()};
      return {leaf,state};
    };
    const owner=pane(0,500),first=pane(500,1000),second=pane(500,1000),leaves=[owner.leaf];
    workspace.iterateAllLeaves=(cb:any)=>leaves.forEach(cb);
    workspace.createLeafBySplit=vi.fn(()=>{const leaf=leaves.includes(first.leaf)?second.leaf:first.leaf;leaves.push(leaf);return leaf;});
    const uri=fileUri(f.loaded.manifest.vault,f.file.path);
    const shift=()=>f.controller.handleLink(uri,f.loaded,f.source,owner.leaf);
    return {...f,workspace,owner,first,second,leaves,uri,shift};
  }
  it('opens the exact file in a new vertical pane to the right and retains the default normal click',async()=>{
    const f=splitFixture();await f.shift();
    expect(f.workspace.createLeafBySplit).toHaveBeenCalledWith(f.owner.leaf,'vertical',false);
    expect(f.first.leaf.openFile).toHaveBeenCalledWith(f.file,{active:true});
    expect(f.previewHomepageFile).not.toHaveBeenCalled();
    await f.controller.handleLink(f.uri,f.loaded,f.source);
    expect(f.previewHomepageFile).toHaveBeenCalledWith(f.file,f.source);
  });
  it('reuses its right split without replacing a pinned or unrelated file',async()=>{
    const f=splitFixture();await f.shift();await f.shift();
    expect(f.workspace.createLeafBySplit).toHaveBeenCalledTimes(1);expect(f.first.leaf.openFile).toHaveBeenCalledTimes(2);
    f.first.state.pinned=true;await f.shift();
    expect(f.workspace.createLeafBySplit).toHaveBeenCalledTimes(2);expect(f.second.leaf.openFile).toHaveBeenCalledTimes(1);
  });
  it('blocks forged or moved links even with Shift, and never opens outside the homepage',async()=>{
    const f=splitFixture();await f.controller.handleLink(f.uri+'&command=untrusted',f.loaded,f.source,f.owner.leaf);
    f.file.path='Moved.md';await f.shift();
    expect(f.workspace.createLeafBySplit).not.toHaveBeenCalled();expect(f.previewHomepageFile).not.toHaveBeenCalled();
  });
});
