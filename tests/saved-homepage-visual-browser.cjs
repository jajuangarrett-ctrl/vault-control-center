// Actual saved homepage surface using fictional content only. No model or network calls.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{buildSync}=require('esbuild');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const out=process.env.HOMEPAGE_EVIDENCE||'/tmp/vcc-homepage-editorial-browser';fs.mkdirSync(out,{recursive:true});
 const bundle=buildSync({stdin:{contents:`
 import {mountHomepageSurface} from './src/saved-homepage-surface';
 import {fixture} from './tests/saved-homepage-fixture';
 window.mountReview=()=>{
 const m=fixture(),p=m.entries.find(e=>e.kind==='file'),q=m.entries.filter(e=>e.kind==='file')[1];
 m.title='Immigrant Student Success Program';
 m.lastRefresh='2026-12-30T23:35:58.982Z';m.lastReviewRun=m.lastRefresh;
 m.analysis={format:'vcc-folder-analysis/1',model:'gpt-6-astra',provider:'codex',effort:'high',reviewed:m.lastRefresh,coverage:{eligible:2,excluded:0},evidence:[p,q].map(e=>({path:e.path,revision:e.mtime+':'+e.size,digest:'a'.repeat(64),evidence:'Synthetic approved note.',reviewed:m.lastRefresh})),findings:[{kind:'overview',title:'Student support is expanding; staffing plans remain open',detail:'The fictional program has a draft implementation plan and an open approval question. The review compares two synthetic program notes.',confidence:'interpretation',sources:[p.path,q.path]},{kind:'risk',title:'Confirm staffing capacity before launch',detail:'The fictional staffing plan identifies a gap. The documents do not establish that staffing has been approved.',confidence:'interpretation',sources:[p.path]},{kind:'next-step',title:'Validate ownership and funding timeline',detail:'Confirm the owner before assigning work; the notes do not identify the final approval date.',confidence:'recommendation',sources:[q.path]},{kind:'decision',title:'The team agreed on a review checkpoint',detail:'No date was stated.',confidence:'documented',sources:[p.path]}]};
 window.opens=[];window.surface=mountHomepageSurface(document.querySelector('#fixture'),m,{mobile:innerWidth<760,onState:()=>{},onReload:async()=>{},onAction:async(a)=>opens.push([a.kind,a.path])});
 };
 `,resolveDir:process.cwd()},bundle:true,write:false,format:'iife'}).outputFiles[0].text;
 const b=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXECUTABLE});
 try{
 for(const width of [320,390,740,1280]){
  const p=await b.newPage({viewport:{width,height:900}});
  // Force offline; all visual media are embedded authored SVG.
  await p.route('**/*',r=>r.abort());
  await p.setContent('<style>body{margin:0}#fixture{height:890px;width:100%}.fjg-vcc-homepage-surface{height:100%}.fjg-vcc-homepage-document{height:calc(100% - 50px)}</style><div id="fixture"></div>');
  await p.addScriptTag({content:bundle});await p.evaluate(()=>window.mountReview());
  const hero=p.locator('.hp-editorial-hero'),review=p.locator('.hp-analysis'),risk=review.locator('[data-kind="risk"]'),next=review.locator('[data-kind="next-step"]');
  assert.ok(await hero.isVisible());assert.equal(await hero.locator('svg').getAttribute('data-topic'),'community');
  assert.match(await p.locator('.hp-metrics').innerText(),/2\/2/);
  assert.ok(await risk.locator('summary').isVisible());assert.ok(await next.locator('summary').isVisible());
  assert.match(await risk.locator('summary').innerText(),/Confirm staffing capacity/);
  assert.equal(await risk.getAttribute('open'),null);await risk.locator('summary').click();assert.notEqual(await risk.getAttribute('open'),null);
  const source=risk.locator('.analysis-sources [data-homepage-action=file]').first();await source.click();await p.waitForTimeout(50);assert.equal(await p.evaluate(()=>opens.at(-1)[0]),'file');
  assert.ok(await p.evaluate(()=>{const d=document.querySelector('.fjg-vcc-homepage-document').shadowRoot.querySelector('.homepage-document');return d.scrollWidth<=d.clientWidth+2}));
  await p.evaluate(()=>document.querySelector('.fjg-vcc-homepage-document').shadowRoot.querySelector('.homepage-document').scrollTop=0);
  await p.screenshot({path:path.join(out,'editorial-'+width+'.png')});
  await review.locator('[data-kind="overview"]').scrollIntoViewIfNeeded();
  await p.screenshot({path:path.join(out,'callouts-'+width+'.png')});await p.close();
 }
 console.log('PASS: dashboard topic art, real metrics, priority callouts, evidence navigation, no overflow, offline at 320/390/740/1280 px.');
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exit(1)});
