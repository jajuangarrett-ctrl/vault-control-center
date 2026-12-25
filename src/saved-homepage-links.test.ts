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
  const plugin={app:{vault:{getName:()=>manifest.vault,getAbstractFileByPath:(p:string)=>p===file.path?file:null},workspace:{getLeaf,iterateAllLeaves:(fn:any)=>fn(leaf),revealLeaf:async()=>{}}}} as unknown as VaultControlCenterPlugin;
  const controller=new HomepageController(plugin),loaded={manifest,file,raw:'fixture'};
  return {controller,loaded,openFile,getLeaf,file};
}
describe('homepage link boundary',()=>{
  it('opens only an inventory file in the current vault',async()=>{
    const f=setup();await f.controller.handleLink(fileUri(f.loaded.manifest.vault,f.file.path),f.loaded);expect(f.openFile).toHaveBeenCalledWith(f.file);
  });
  it.each(['javascript:alert(1)','https://example.test','obsidian://open?vault=Other&file=Programs%2FExample%2FRoot%20note.md','obsidian://open?vault=Fixture%20Vault&file=Outside%2Ffile.md','obsidian://open?vault=Fixture%20Vault&file=Programs%2FExample%2FRoot%20note.md&command=delete','obsidian://open?vault=Fixture%20Vault&file=Programs%2FExample%2FRoot%20note.md&file=Outside.md','obsidian://advanced-uri?command=anything'])('blocks %s',async href=>{
    const f=setup();await f.controller.handleLink(href,f.loaded);expect(f.getLeaf).not.toHaveBeenCalled();
  });
  it('routes Refresh only for the exact generated homepage link',async()=>{
    const f=setup(),refresh=vi.spyOn(f.controller,'refresh').mockResolvedValue();
    const uri=homepageUri(f.loaded.manifest,'refresh');await f.controller.handleLink(uri+'&command=other',f.loaded);expect(refresh).not.toHaveBeenCalled();
    await f.controller.handleLink(uri,f.loaded);expect(refresh).toHaveBeenCalledWith(f.loaded);
  });
  it('rejects external protocol requests with wrong vault or extra arguments before reading files',async()=>{
    const f=setup(),read=vi.spyOn(f.controller.store,'read');
    await f.controller.protocol({vault:'Other',page:f.loaded.manifest.page,id:f.loaded.manifest.id,do:'refresh'});
    await f.controller.protocol({vault:f.loaded.manifest.vault,page:f.loaded.manifest.page,id:f.loaded.manifest.id,do:'refresh',command:'x'});
    expect(read).not.toHaveBeenCalled();
  });
});
