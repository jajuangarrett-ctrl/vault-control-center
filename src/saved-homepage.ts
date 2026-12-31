import {validateAnalysis,type FolderAnalysis} from './saved-homepage-analysis';
import {homepageTopic,topicIllustration,findingIcon,editorialCss} from './saved-homepage-visual';
/** Portable, script-free homepages. The embedded manifest is the single sync unit. */
export const HOME_MARKER = '<!-- VCC_FOLDER_HOMEPAGE_V1\n';
export const HOME_LIMIT = 6_000_000;
export type HomeEntry = { path: string; kind: 'file' | 'folder'; mtime: number; size: number };
export type HomePin = { path: string; label: string; description: string };
export type HomeSection = 'documents' | 'folders' | 'recent';
export type FileChangeRun = {at:string; added:string[]; modified:string[]; removed:string[]};
export const MAX_CHANGE_RUNS=20, MAX_CHANGE_PATHS=12000;
export interface SavedHomepage {
  format: 'vcc-folder-homepage/1'; id: string; folder: string; page: string; vault: string;
  title: string; intro: string; callout: string; defaultView: 'live' | 'saved';
  documents: HomePin[]; folders: HomePin[]; sections: HomeSection[];
  entries: HomeEntry[]; generated: string; revision: number; analysis?: FolderAnalysis;
  lastRefresh?: string; lastReviewRun?: string; fileChanges?: FileChangeRun[]; visualTemplate?: 'editorial-v1';
}
export const escapeHtml = (s: string): string => s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export function safeHomePath(path: unknown): path is string {
  return typeof path === 'string' && path.length > 0 && path.length < 2000 &&
    !/[\\\x00-\x1f\x7f:]/.test(path) && path.split('/').every(p => !!p && !p.trim().startsWith('.'));
}
export const homeChild = (path: string, folder: string) => safeHomePath(path) && path.startsWith(folder + '/');
export const homeName = (path: string) => path.split('/').pop()!;
export const homeParent = (path: string) => path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
export function homepageUri(m: SavedHomepage, action: 'open' | 'refresh' | 'customize' | 'overview' | 'analyze'): string {
  return 'obsidian://vcc-homepage?vault=' + encodeURIComponent(m.vault) + '&page=' + encodeURIComponent(m.page) + '&id=' + encodeURIComponent(m.id) + '&do=' + action;
}
export function fileUri(vault: string, path: string): string {
  if (!safeHomePath(path)) throw Error('Invalid file path.');
  return 'obsidian://open?vault=' + encodeURIComponent(vault) + '&file=' + encodeURIComponent(path);
}
export function changedEntries(before: HomeEntry[], after: HomeEntry[]) {
  const old = new Map(before.map(e => [e.path, e]));
  const current = new Map(after.map(e => [e.path, e]));
  return {
    added: after.filter(e => !old.has(e.path)).length,
    updated: after.filter(e => { const p = old.get(e.path); return p && (p.mtime !== e.mtime || p.size !== e.size || p.kind !== e.kind); }).length,
    removed: before.filter(e => !current.has(e.path)).length,
  };
}
export function fileChanges(before:HomeEntry[],after:HomeEntry[],at:string):FileChangeRun {
  const old=new Map(before.filter(e=>e.kind==='file').map(e=>[e.path,e]));
  const current=new Map(after.filter(e=>e.kind==='file').map(e=>[e.path,e]));
  return {at,added:[...current.keys()].filter(p=>!old.has(p)).sort(),modified:[...current.keys()].filter(p=>{const a=old.get(p),b=current.get(p)!;return a&&(a.mtime!==b.mtime||a.size!==b.size);}).sort(),removed:[...old.keys()].filter(p=>!current.has(p)).sort()};
}
export const changeCount=(r:FileChangeRun)=>r.added.length+r.modified.length+r.removed.length;
export function appendFileChanges(history:FileChangeRun[],run:FileChangeRun):FileChangeRun[]{
  if(!changeCount(run))return history;
  const next=[run,...history].slice(0,MAX_CHANGE_RUNS);
  while(next.length>1&&next.reduce((n,r)=>n+changeCount(r),0)>MAX_CHANGE_PATHS)next.pop();
  return next;
}
export function validateHomepage(value: unknown): SavedHomepage {
  const m = value as SavedHomepage;
  const bad = () => { throw Error('This homepage has invalid or conflicted settings. Restore a known good copy before refreshing.'); };
  const text = (s: unknown, max: number) => typeof s === 'string' && s.length <= max;
  if (!m || m.format !== 'vcc-folder-homepage/1' || !/^[a-f0-9-]{36}$/.test(m.id) ||
    !safeHomePath(m.folder) || !homeChild(m.page, m.folder) || homeParent(m.page) !== m.folder || !m.page.endsWith('.html') ||
    !text(m.vault, 250) || !text(m.title, 200) || !m.title.trim() || !text(m.intro, 1000) || !text(m.callout, 2000) ||
    !['live','saved'].includes(m.defaultView) || !Number.isSafeInteger(m.revision) || m.revision < 1 ||
    !text(m.generated, 40) || !Number.isFinite(Date.parse(m.generated)) ||
    !Array.isArray(m.entries) || m.entries.length > 6000 || !Array.isArray(m.sections) ||
    m.sections.length > 3 || new Set(m.sections).size !== m.sections.length || m.sections.some(s => !['documents','folders','recent'].includes(s))) bad();
  if (m.entries.some(e => !e || !homeChild(e.path, m.folder) || e.path === m.page || !['file','folder'].includes(e.kind) ||
    !Number.isFinite(e.mtime) || e.mtime < 0 || !Number.isFinite(e.size) || e.size < 0) || new Set(m.entries.map(e=>e.path)).size !== m.entries.length) bad();
  for (const pins of [m.documents, m.folders]) {
    if (!Array.isArray(pins) || pins.length > 60 || pins.some(p => !p || !homeChild(p.path,m.folder) || p.path === m.page ||
      !text(p.label,200) || !text(p.description,500)) || new Set(pins.map(p=>p.path)).size !== pins.length) bad();
  }
  const validDate=(v:unknown)=>typeof v==='string'&&v.length<=40&&Number.isFinite(Date.parse(v));
  if((m.lastRefresh!==undefined&&!validDate(m.lastRefresh))||(m.lastReviewRun!==undefined&&!validDate(m.lastReviewRun)))bad();
  if(m.fileChanges!==undefined){
    if(!Array.isArray(m.fileChanges)||m.fileChanges.length>MAX_CHANGE_RUNS)bad();
    let count=0;
    for(const run of m.fileChanges){
      if(!run||!validDate(run.at))bad();
      const seen=new Set<string>();
      for(const list of [run.added,run.modified,run.removed]){
        if(!Array.isArray(list)||list.length>6000)bad();
        for(const path of list){if(!homeChild(path,m.folder)||path===m.page||seen.has(path))bad();seen.add(path);count++;}
      }
      if(!seen.size||count>MAX_CHANGE_PATHS)bad();
    }
  }
  if(m.visualTemplate!==undefined&&m.visualTemplate!=='editorial-v1')bad();
  if(m.analysis!==undefined) validateAnalysis(m.analysis,p=>homeChild(p,m.folder)&&p!==m.page);
  return m;
}
export function parseHomepage(raw: string): SavedHomepage | null {
  if (!raw.startsWith(HOME_MARKER)) return null;
  if (raw.length > HOME_LIMIT) throw Error('This homepage exceeds the supported size. It was left unchanged.');
  const end = raw.indexOf('\n-->\n', HOME_MARKER.length);
  if (end < 0) throw Error('The homepage settings are incomplete. Wait for sync or restore a known good copy.');
  let m: SavedHomepage;
  try { m = validateHomepage(JSON.parse(raw.slice(HOME_MARKER.length,end))); }
  catch { throw Error('The homepage settings are invalid. Wait for sync or restore a known good copy.'); }
  if (renderHomepage(m) !== raw) throw Error('This homepage was edited outside Customize or has a sync conflict. It was left unchanged. Restore a known good copy before refreshing.');
  return m;
}

const css = `
:root{--canvas:#fafbf8;--paper:#fff;--ink:#243247;--muted:#536578;--line:#d9e2dd;--calm:#e6f1e9;--accent:#315e51;--rail:#f0f3ee;color-scheme:light;font:16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:var(--ink);background:var(--canvas)}
*{box-sizing:border-box}body{margin:0}a{color:inherit;text-decoration:none}button,input,summary,label,a{touch-action:manipulation}a:focus-visible,summary:focus-visible,input:focus-visible+label{outline:3px solid var(--accent);outline-offset:3px}a:hover{background:var(--calm)}.skip{position:absolute;left:-9999px}.skip:focus{left:20px;top:10px;z-index:5;background:white;padding:12px}h1,h2,h3,p{margin:0}h1{font-size:clamp(28px,3.1vw,44px);line-height:1.15;letter-spacing:-.035em;font-weight:750}h2{font-size:24px;letter-spacing:-.025em}h3{font-size:18px}small,.muted{color:var(--muted)}.layout{display:grid;grid-template-columns:252px minmax(0,1fr);min-height:100vh}.nav{background:var(--rail);padding:30px 20px;position:sticky;top:0;align-self:start;height:100vh;overflow:auto;border-right:1px solid var(--line)}.nav h2{font-size:19px;margin:8px 0 24px}.eyebrow{font-size:12px;font-weight:750;text-transform:uppercase;letter-spacing:.07em;color:var(--accent)}.nav a{display:flex;align-items:center;gap:8px;min-height:44px;padding:9px 12px;border-radius:8px;margin:3px 0;font-size:14px;overflow-wrap:anywhere}.nav .active{background:var(--calm);font-weight:650}.nav .folder-heading{margin:26px 0 12px;padding-top:22px;border-top:1px solid var(--line)}.nav-close,.nav-open{cursor:pointer;border:1px solid var(--line);border-radius:8px;align-items:center;justify-content:center;min-height:44px;padding:8px 14px;background:var(--paper);font-size:14px}.nav-close{display:flex;margin-top:24px}.nav-open{display:none}.nav-state{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}.nav-state:checked~.layout{grid-template-columns:1fr}.nav-state:checked~.layout>.nav{display:none}.nav-state:checked~.layout .nav-open{display:inline-flex}main{padding:28px clamp(20px,4vw,52px) 50px;min-width:0;max-width:1560px;width:100%;margin:0 auto}.topbar{display:flex;align-items:center;gap:14px;justify-content:space-between;margin-bottom:28px}.crumb{font-size:14px;color:var(--muted);overflow-wrap:anywhere}.actions{display:flex;align-items:center;flex-wrap:wrap;gap:8px}.button{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:10px 18px;border:1px solid var(--line);border-radius:9px;background:var(--paper);font-size:14px;font-weight:600}.primary{background:var(--accent);color:white;border-color:var(--accent)}.primary:hover{background:#244b40}.hero{display:flex;gap:22px;align-items:center;background:var(--calm);border-radius:15px;padding:28px 30px;margin-bottom:26px}.hero-icon{background:#d0e5d7;border-radius:13px;display:flex;align-items:center;justify-content:center;flex-shrink:0;width:64px;height:64px;color:var(--accent)}.hero p{margin-top:12px;color:var(--muted)}.start{display:flex;align-items:center;justify-content:space-between;gap:16px;margin:0 0 28px}.start p{margin-top:6px;white-space:pre-wrap}.section-heading{display:flex;gap:16px;align-items:baseline;justify-content:space-between;margin:28px 0 12px}.section-heading small{font-size:12px}.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));gap:14px}.card{display:flex;align-items:flex-start;gap:12px;min-height:100px;border:1px solid var(--line);border-radius:11px;background:var(--paper);padding:18px;overflow-wrap:anywhere}.card strong{display:block;font-size:17px;line-height:1.35}.card small{display:block;margin-top:8px;font-size:13px}.icon{width:24px;height:24px;flex-shrink:0;stroke:var(--accent);fill:none;stroke-width:1.7}.missing{border-style:dashed;color:var(--muted)}.missing strong{font-weight:500}.rows{list-style:none;padding:0;margin:12px 0}.rows li{border-bottom:1px solid var(--line)}.rows a{display:flex;gap:12px;align-items:center;padding:13px 8px;min-height:48px;overflow-wrap:anywhere}.rows .row-copy{flex:1;min-width:0}.rows strong{display:block;font-size:15px;font-weight:600}.rows small{display:block;font-size:12px}.date{white-space:nowrap;font-size:12px;color:var(--muted)}.empty{padding:16px 0;color:var(--muted);font-size:14px}.page{display:none;scroll-margin-top:20px}.home-page{display:block}.pages:has(>.page:target)>.home-page{display:none}.pages>.page:target{display:block}.pages>.home-page:target{display:block}.section-intro{margin-top:10px;color:var(--muted)}details.tree{margin:10px 0;border:1px solid var(--line);border-radius:9px;background:var(--paper)}details.tree>summary{cursor:pointer;padding:13px 16px;font-weight:600;min-height:48px;overflow-wrap:anywhere}details.tree>.tree-body{padding:0 14px 12px}details.tree details{margin-left:10px}footer{margin-top:32px;padding-top:18px;border-top:1px solid var(--line);font-size:12px;color:var(--muted)}footer p{margin:8px 0}.folder-back{margin-bottom:22px}.plain-links{display:flex;flex-wrap:wrap;gap:10px}.plain-links a{padding:12px;min-height:44px;border:1px solid var(--line);border-radius:8px}::selection{background:#c8e3d4}
@media(min-width:1500px){.cards{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media(max-width:760px){.layout{display:block}.nav{display:none;position:static;height:auto;border-right:0;border-bottom:1px solid var(--line);padding:18px 20px}.nav-state:checked~.layout>.nav{display:block}.nav-state:checked~.layout{display:block}.nav-open{display:inline-flex}.nav-close{display:flex}main{padding:20px 18px 36px}.topbar{flex-wrap:wrap;gap:12px;margin-bottom:18px}.crumb{width:100%;order:3;font-size:12px}.hero{padding:24px 20px;gap:14px;align-items:flex-start}.hero-icon{width:42px;height:42px;border-radius:9px}.hero h1{font-size:30px}.hero p{font-size:13px}.start{align-items:flex-start;flex-direction:column}.section-heading{align-items:flex-start;flex-direction:column;gap:4px}.cards{grid-template-columns:1fr}.card{min-height:90px}.date{display:none}.rows strong{font-size:14px}h2{font-size:22px}.button{padding:10px 14px}details.tree details{margin-left:0}.nav-close .wide{display:none}}
@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important}}`;

const folderIcon = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7V5a1 1 0 0 1 1-1h5l2 3M3 7h17a1 1 0 0 1 1 1v12H3z"/></svg>';
const fileIcon = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="2" width="14" height="20" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>';
export function renderHomepage(m: SavedHomepage, showLegacyStatus=false, showEditorial=false): string {
  const editorial=showEditorial||m.visualTemplate==='editorial-v1';
  const esc = escapeHtml;
  const rel = (p:string) => p.slice(m.folder.length+1);
  const folders = m.entries.filter(e=>e.kind==='folder');
  const files = m.entries.filter(e=>e.kind==='file');
  const byPath = new Map(m.entries.map(e=>[e.path,e]));
  const folderId = (p:string) => 'folder-' + encodeURIComponent(rel(p));
  const link = (href:string,body:string,cls='') => `<a href="${esc(href)}"${cls?` class="${cls}"`:''}>${body}</a>`;
  const action = (a:'open'|'refresh'|'customize'|'overview'|'analyze', label:string,cls='button') => link(homepageUri(m,a),esc(label),cls);
  const folderLink = (p:string, label=homeName(p),cls='') => link('#'+folderId(p),folderIcon+esc(label),cls);
  const row = (e:HomeEntry) => `<li>${link(fileUri(m.vault,e.path),fileIcon+`<span class="row-copy"><strong>${esc(homeName(e.path))}</strong><small>${esc(homeParent(e.path)===m.folder?'Top level':rel(homeParent(e.path)))}</small></span><span class="date">${new Date(e.mtime).toISOString().slice(0,10)}</span>`)}</li>`;
  const rows = (items:HomeEntry[]) => items.length?`<ul class="rows">${items.map(row).join('')}</ul>`:'<p class="empty">No files in this folder yet.</p>';
  const pin = (p:HomePin,kind:'file'|'folder') => {
    const e=byPath.get(p.path), body=(kind==='folder'?folderIcon:fileIcon)+`<span><strong>${esc(p.label||homeName(p.path))}</strong><small>${esc(p.description||rel(p.path))}</small>${e?.kind===kind?'':'<small>Unavailable · kept in place. Reassign in Customize.</small>'}</span>`;
    return e?.kind===kind?link(kind==='folder'?'#'+folderId(p.path):fileUri(m.vault,p.path),body,'card'):`<div class="card missing">${body}</div>`;
  };
  const recent = [...files].sort((a,b)=>b.mtime-a.mtime||a.path.localeCompare(b.path)).slice(0,30);
  const sections:Record<HomeSection,string>={
    documents:`<section><div class="section-heading"><h2>Featured documents</h2><small>Edit pins in Customize</small></div><div class="cards">${m.documents.map(p=>pin(p,'file')).join('')}</div>${m.documents.length?'':'<p class="empty">Choose your most-used documents in Customize homepage.</p>'}</section>`,
    folders:`<section><div class="section-heading"><h2>Explore by folder</h2><small>All folders remain available in All files</small></div><div class="cards">${m.folders.map(p=>pin(p,'folder')).join('')}</div>${m.folders.length?'':'<p class="empty">Choose highlighted folders in Customize homepage.</p>'}</section>`,
    recent:`<section><div class="section-heading"><h2>Recent changes</h2>${link('#recent','Open recently updated →')}</div>${rows(recent.slice(0,5))}</section>`,
  };
  const children = (p:string) => folders.filter(e=>homeParent(e.path)===p);
  const direct = (p:string) => files.filter(e=>homeParent(e.path)===p);
  const tree = (p:string):string => `<details class="tree"><summary>${esc(homeName(p))}</summary><div class="tree-body">${folderLink(p,'Open folder section','button')}${rows(direct(p))}${children(p).map(e=>tree(e.path)).join('')}</div></details>`;
  const review=m.analysis;
  const analysisCss=review?`.hero{padding:16px 20px;gap:12px;margin-bottom:12px}.hero-icon{width:40px;height:40px}.hero h1{font-size:clamp(24px,3vw,34px)}.hero p{margin-top:5px}.topbar{margin-bottom:12px}.start{margin-bottom:12px}.start p{margin-top:3px}.hp-analysis{border:1px solid var(--line);border-radius:13px;background:var(--paper);padding:18px;margin:18px 0}.hp-analysis h2{margin-bottom:5px}.hp-analysis .analysis-meta{font-size:12px;color:var(--muted);margin-bottom:12px}.analysis-finding{border-bottom:1px solid var(--line);padding:12px 0}.analysis-finding:last-child{border:0}.analysis-finding h3{font-size:16px;margin-bottom:5px}.analysis-finding p{font-size:14px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere}.analysis-kind{font-size:11px;text-transform:uppercase;letter-spacing:.05em;font-weight:700;color:var(--accent)}.analysis-sources{display:flex;flex-wrap:wrap;gap:5px;margin-top:7px}.analysis-sources a{border:1px solid var(--line);border-radius:6px;padding:5px 8px;font-size:12px;overflow-wrap:anywhere}.analysis-stale{color:#865517;font-size:13px;margin:8px 0}.analysis-group>.section-heading{margin:14px 0 0}.analysis-group h3{font-weight:750}.analysis-group>summary{cursor:pointer;padding:10px 0;font-weight:700}.analysis-sources small{font-size:12px}`:'';
  const analysisSection=review?(()=>{
    const labels={overview:'Folder at a glance',theme:'Key themes',development:'Recent developments',decision:'Decisions',question:'Open questions',risk:'Risks and gaps','next-step':'Recommended next steps'};
    const sourceMap=new Map(review.evidence.map(e=>[e.path,e]));
    const current=(path:string)=>{const e=byPath.get(path),r=sourceMap.get(path);return e?.kind==='file'&&r&&e.mtime+':'+e.size===r.revision;};
    const stale=review.evidence.filter(e=>!current(e.path)).length;
    const finding=(f:typeof review.findings[number])=>`<div class="analysis-finding"><div class="analysis-kind">${esc(f.confidence==='documented'?'Documented':f.confidence==='interpretation'?'AI interpretation':'AI recommendation')}</div><h3>${esc(f.title)}</h3><p>${esc(f.detail)}</p><div class="analysis-sources">${f.sources.map(p=>byPath.get(p)?.kind==='file'?link(fileUri(m.vault,p),esc(homeName(p))+(current(p)?'':' · changed'),'source'):`<small>${esc(homeName(p))} · unavailable</small>`).join('')}</div></div>`;
    const kinds=editorial?(['overview','risk','next-step','development','decision','question','theme'] as const):(['overview','development','decision','question','risk','next-step','theme'] as const);
    return `<section class="hp-analysis" aria-label="AI folder review"><div class="section-heading"><h2>AI folder review</h2>${action('analyze',review.coverage?'Refresh new or changed files':'Analyze contents')}</div><p class="analysis-meta">${review.provider==='codex'?'GPT-6 Astra · Codex plan':'GPT-6.3 Astra'} · High reasoning · ${review.coverage?`${review.evidence.length} of ${review.coverage.eligible} eligible files reviewed · ${review.coverage.excluded} excluded · at last review`:`${review.evidence.length} reviewed sources of ${files.length} visible files`} · ${esc(review.reviewed.replace('T',' ').slice(0,16))} UTC${review.coverage?'':' · selected documents only'}</p>${stale?`<p class="analysis-stale">${stale} reviewed source(s) changed or are unavailable at the last file refresh. Refresh the analysis before relying on them.</p>`:''}${kinds.map(k=>{const items=review.findings.filter(f=>f.kind===k);return items.length?`<details class="analysis-group"${editorial?` data-kind="${k}"`:''}${k==='overview'?' open':''}><summary>${editorial?`${findingIcon(k)}<span class="hp-summary-copy"><span class="hp-summary-title">${labels[k]} <span class="hp-count">${items.length}</span></span><span class="hp-summary-preview">${esc(items[0].title)}${items.length>1?' · +'+(items.length-1)+' more':''}</span></span>`:`${labels[k]} · ${items.length}`}</summary>${items.map(finding).join('')}</details>`:'';}).join('')}<p class="analysis-meta">AI observations are not verified task statuses; use the live Objective Manager section for actual objectives and actions.</p></section>`;
  })():'';
  const time=(value:string)=>`<time class="hp-run-time" datetime="${esc(value)}">${esc(new Date(value).toISOString().replace('T',' ').slice(0,16))} UTC</time>`;
  const history=m.fileChanges??[];
  const latest=history[0];
  const showStatus=showLegacyStatus||m.lastRefresh!==undefined||m.lastReviewRun!==undefined||m.fileChanges!==undefined;
  const status=showStatus?`<section aria-label="Refresh history" style="background:var(--paper);border:1px solid var(--line);border-radius:9px;padding:12px 16px;margin:0 0 14px;font-size:13px;overflow-wrap:anywhere"><p><strong>${m.lastRefresh?'Last dashboard refresh':'Last saved (before refresh tracking)'}:</strong> ${time(m.lastRefresh??m.generated)} · <strong>${m.lastReviewRun?'Last AI review run':'Last AI analysis'}:</strong> ${m.lastReviewRun||review?.reviewed?time(m.lastReviewRun??review!.reviewed):'Not run yet'}</p><details style="margin-top:7px"><summary style="cursor:pointer;font-weight:650">File change history${latest?` · +${latest.added.length} added · ${latest.modified.length} modified · −${latest.removed.length} removed`:''}</summary><p style="color:var(--muted);margin:8px 0">Changes are detected between saved inventories. Removed means no longer visible in this folder (including moved or renamed files). Retains up to 20 change runs, subject to storage limits.</p>${history.length?history.map((run,i)=>`<details${i===0?' open':''} style="margin:8px 0"><summary style="cursor:pointer">${time(run.at)} · +${run.added.length} / ${run.modified.length} modified / −${run.removed.length}</summary>${(['added','modified','removed'] as const).map(kind=>run[kind].length?`<p style="font-weight:650;margin-top:8px">${kind[0].toUpperCase()+kind.slice(1)} (${run[kind].length})</p><ul style="margin:4px 0;padding-left:20px">${run[kind].map(path=>`<li>${kind!=='removed'&&byPath.get(path)?.kind==='file'?link(fileUri(m.vault,path),esc(rel(path))):esc(rel(path))}</li>`).join('')}</ul>`:'').join('')}</details>`).join(''):'<p>No file changes recorded yet. History begins after this update.</p>'}</details></section>`:'';
  const hero=editorial?`<div class="hero hp-editorial-hero"><div class="hero-copy"><div class="hero-kicker">Folder intelligence · Workspace</div><h1>${esc(m.title)}</h1><p>${esc(m.intro)}</p></div>${topicIllustration(homepageTopic(m))}</div>`:`<div class="hero"><div class="hero-icon">${folderIcon}</div><div><h1>${esc(m.title)}</h1><p>${esc(m.intro)}</p></div></div>`;
  const metric=(value:string|number,name:string,cls='')=>`<div class="hp-metric ${cls}"><strong>${value}</strong><small>${name}</small></div>`;
  const metrics=editorial?`<div class="hp-metrics" aria-label="Folder snapshot">${metric(files.length,'Visible files')}${metric(review?review.evidence.length+(review.coverage?'/'+review.coverage.eligible:''):'—','Reviewed sources')}${metric(review?review.findings.filter(f=>f.kind==='risk').length:'—','AI-identified risks','hp-risk-metric')}${metric(review?review.findings.filter(f=>f.kind==='next-step').length:'—','Suggested next steps','hp-next-metric')}</div>`:'';
  const emptyReview=editorial&&!review?`<section class="hp-review-empty"><h2>Get a content-aware overview</h2><p>Analyze eligible documents to surface decisions, risks, themes, and next steps with source links. Until then, the file index and live objectives are available.</p>${action('analyze','Analyze contents')}</section>`:'';
  const json=JSON.stringify(m).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026');
  return HOME_MARKER+json+'\n-->\n'+`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src 'none'; script-src 'none'; connect-src 'none'; base-uri 'none'; form-action 'none'"><meta name="fjg-navigation" content="page-sections"><title>${esc(m.title)}</title><style>${css}${analysisCss}${editorial?editorialCss:''}</style></head>
<body><a href="#home" class="skip">Skip to homepage</a><input type="checkbox" id="nav-toggle" class="nav-state" aria-label="Show or hide sections"><div class="layout"><aside class="nav" aria-label="Sections"><div class="eyebrow">${esc(m.vault)}</div><h2>${esc(m.title)}</h2><nav>${link('#home','Home','active')}${link('#all-files','All files')}${link('#recent','Recently updated')}${action('customize','Customize homepage','')}${action('overview','Live folder overview','')}<div class="eyebrow folder-heading">Highlighted folders</div>${m.folders.filter(p=>byPath.get(p.path)?.kind==='folder').map(p=>folderLink(p.path,p.label||homeName(p.path))).join('')}${link('#all-files','More folders ›')}</nav><label class="nav-close" for="nav-toggle">Hide sections</label></aside>
<main id="main"><header class="topbar"><label class="nav-open" for="nav-toggle" data-fjg-section-toggle>☰ Sections</label><span class="crumb">${esc(m.title)} / Home</span><div class="actions">${action('refresh','↻ Refresh','button primary')}${action('customize','Customize','button')}</div></header>${status}<div class="pages">
<section class="page home-page" id="home">${hero}${metrics}<div class="start"><div><div class="eyebrow">Start here</div><p>${esc(m.callout)}</p></div><div class="actions">${link('#all-files','All files','button')}${action('overview','Live overview')}</div></div>${analysisSection}${emptyReview}${m.sections.map(s=>sections[s]).join('')}</section>
<section class="page" id="all-files"><h1${editorial?' class="hp-subpage-heading"':''}>All files</h1><p class="section-intro">Every visible file, organized by its real folder. Open a folder to see its files.</p><h2 class="section-heading">Files at the top level</h2>${rows(direct(m.folder))}${children(m.folder).map(e=>tree(e.path)).join('')}</section>
<section class="page" id="recent"><h1${editorial?' class="hp-subpage-heading"':''}>Recently updated</h1><p class="section-intro">The 30 most recently modified files at the last refresh.</p>${rows(recent)}</section>
${folders.map(e=>`<section class="page" id="${esc(folderId(e.path))}"><div class="folder-back">${link(homeParent(e.path)===m.folder?'#all-files':'#'+folderId(homeParent(e.path)),'‹ Back to parent folder','button')}</div><h1${editorial?' class="hp-subpage-heading"':''}>${esc(homeName(e.path))}</h1><p class="section-intro">${esc(rel(e.path))}</p><div class="plain-links">${children(e.path).map(f=>folderLink(f.path)).join('')}</div>${rows(direct(e.path))}</section>`).join('')}</div>
<footer><p>${files.length} files · ${folders.length} folders · ${showStatus?"Saved":"Refreshed"} ${esc(m.generated.replace('T',' ').slice(0,16))} UTC</p><p>Refresh and Customize run in Vault Control Center. If another HTML reader blocks these buttons, open this folder in VCC and choose Open homepage or Refresh homepage.</p><p>Hidden, system and sensitive paths are excluded. Missing pins stay in place until you reassign or remove them.</p></footer></main></div></body></html>\n`;
}
