import { describe, expect, it } from 'vitest';
import { changedEntries, fileUri, homeChild, parseHomepage, renderHomepage, safeHomePath, validateHomepage, type SavedHomepage } from './saved-homepage';
import {fixture} from '../tests/saved-homepage-fixture';
describe('portable saved homepage',()=>{
  it('round trips its single sync unit, without script or network resources',()=>{
    const m=fixture(),html=renderHomepage(m); expect(parseHomepage(html)).toEqual(m);
    expect(html).not.toMatch(/<script|<iframe|https?:\/\//i); expect(html).toContain("script-src 'none'");
    expect(html).toContain('id="all-files"'); expect(html).toContain('Files at the top level');
  });
  it('escapes hostile title, labels and comment terminators',()=>{
    const m=fixture();m.title='</title><script>alert(1)</script>';m.documents[0].label='--><img src=x onerror=alert(1)>';
    const html=renderHomepage(m);expect(html).not.toContain('<script>');expect(html).not.toContain('<img');expect(parseHomepage(html)).toEqual(m);
  });
  it.each(['../escape','a/../b','/absolute','a\\b','a//b','a/.obsidian/b','a/./b','javascript:run','a/b\nfile','a/ ../b'])('rejects unsafe path %s',path=>expect(safeHomePath(path)).toBe(false));
  it('encodes punctuation, Unicode and literal percent filenames as exact app URI values',()=>{
    const path='Programs/Example/Form "signed" #1 & 50% résumé.md';const uri=new URL(fileUri('Fixture Vault',path));
    expect(uri.searchParams.get('file')).toBe(path);expect(uri.hash).toBe('');expect(homeChild('Programs/Example2/x','Programs/Example')).toBe(false);
  });
  it('rejects manual body edits and malformed metadata',()=>{
    const html=renderHomepage(fixture());expect(()=>parseHomepage(html+'manual edit')).toThrow(/edited/);
    expect(()=>parseHomepage(html.replace('"revision":1','"revision":0'))).toThrow();expect(parseHomepage('<!doctype html>ordinary')).toBeNull();
  });
  it('preserves unavailable pin positions and order, including hidden sections',()=>{
    const m=fixture();m.documents.unshift({path:'Programs/Example/Missing.md',label:'Keep first',description:'My own words'});m.sections=['folders'];
    const parsed=parseHomepage(renderHomepage(m))!;expect(parsed.documents[0].label).toBe('Keep first');expect(parsed.sections).toEqual(['folders']);
    m.sections.push('documents');expect(renderHomepage(m)).toContain('Unavailable · kept in place');
  });
  it('detects metadata additions, modifications, deletions and path moves',()=>{
    const before=fixture().entries,after=before.slice(1).map(e=>e.path.endsWith('.pdf')?{...e,size:19}:e);
    after.push({path:'Programs/Example/New.md',kind:'file',mtime:5,size:1});expect(changedEntries(before,after)).toEqual({added:1,updated:1,removed:1});
    expect(changedEntries(before,before)).toEqual({added:0,updated:0,removed:0});
  });
  it('rejects duplicate or out of scope inventory and pins',()=>{
    const m=fixture();m.entries.push(m.entries[0]);expect(()=>validateHomepage(m)).toThrow();
    const n=fixture();n.documents[0].path='Outside/Secret.md';expect(()=>validateHomepage(n)).toThrow();
  });
});
