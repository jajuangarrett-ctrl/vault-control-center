import { describe, expect, it } from 'vitest';
import { fixture } from '../tests/saved-homepage-fixture';
import { fileUri, homepageUri } from './saved-homepage';
import { HomepageNavigation, homepageAction, homepageBreadcrumbs, folderSection, parentSection } from './saved-homepage-navigation';
describe('saved homepage navigation',()=>{
  it('restores previous folder scroll, expanded trees and section menu without duplicate history',()=>{
    const m=fixture(),n=new HomepageNavigation(m);n.go('all-files');n.capture({top:321,nav:true,expanded:[folderSection(m,m.folders[0].path)]});
    n.go(folderSection(m,m.folders[0].path));expect(n.go(n.current.section)).toBe(false);expect(n.past).toHaveLength(2);
    n.back();expect(n.current).toEqual({section:'all-files',top:321,nav:true,expanded:[folderSection(m,m.folders[0].path)]});
    const restored=new HomepageNavigation(m,n.state());expect(restored.state()).toEqual(n.state());
  });
  it('validates restored history and bounds memory',()=>{
    const m=fixture(),n=new HomepageNavigation(m,{current:{section:'outside',top:Infinity,expanded:['outside']},past:Array(70).fill({section:'home',top:-1})});
    expect(n.current).toEqual({section:'home',top:0,expanded:[],nav:false});expect(n.past).toHaveLength(32);expect(n.go('outside')).toBe(false);
  });
  it('maps only exact generated actions and safe inventory file links',()=>{
    const m=fixture();expect(homepageAction(m,homepageUri(m,'refresh'))).toEqual({kind:'refresh'});expect(homepageAction(m,homepageUri(m,'analyze'))).toEqual({kind:'analyze'});expect(homepageAction(m,homepageUri(m,'analyze')+'&extra=1')).toBeNull();
    expect(homepageAction(m,fileUri(m.vault,m.entries[0].path))).toEqual({kind:'file',path:m.entries[0].path});
    for(const href of ['javascript:alert(1)','https://example.com','#outside',fileUri('Other',m.entries[0].path),fileUri(m.vault,m.entries[0].path)+'&command=delete',homepageUri(m,'refresh')+'&extra=1'])expect(homepageAction(m,href)).toBeNull();
  });
  it('builds familiar parent and tappable folder-path navigation',()=>{
    const m=fixture(),path=m.folders[0].path+'/Nested';m.entries.push({path,kind:'folder',mtime:0,size:0});
    expect(homepageBreadcrumbs(m,folderSection(m,path)).map(c=>c.label)).toEqual(['Example','Program Overview','Nested']);
    expect(parentSection(m,folderSection(m,path))).toBe(folderSection(m,m.folders[0].path));expect(parentSection(m,'home')).toBeNull();
  });
});
