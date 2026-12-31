// Render the actual new surface, not a screenshot mock. Synthetic sources and manager only.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{buildSync}=require('esbuild');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const out=process.env.HOMEPAGE_EVIDENCE||'/tmp/vcc-homepage-analysis-browser';fs.mkdirSync(out,{recursive:true});
 const bundle=buildSync({stdin:{contents:`
 import {mountHomepageSurface} from './src/saved-homepage-surface';
 import {mountSavedHomepageObjectives} from './src/saved-homepage-objectives';
 import {fixture} from './tests/saved-homepage-fixture';
 window.mountReview=()=>{
 const m=fixture(),p=m.entries.find(e=>e.kind==='file'),q=m.entries.filter(e=>e.kind==='file')[1];
 m.analysis={format:'vcc-folder-analysis/1',model:'gpt-6.3-astra',effort:'high',reviewed:'2026-12-30T20:00:00Z',evidence:[p,q].map(e=>({path:e.path,revision:e.mtime+':'+e.size,digest:'a'.repeat(64),evidence:'Synthetic approved note.',reviewed:'2026-12-30T20:00:00Z'})),findings:[{kind:'overview',title:'Program operation and next milestone',detail:'The program has a draft implementation plan and an open approval question. The review compares the selected program notes.',confidence:'documented',sources:[p.path,q.path]},{kind:'decision',title:'The team agreed on a review checkpoint',detail:'The decision is recorded in the selected source. No date was stated.',confidence:'documented',sources:[p.path]},{kind:'next-step',title:'Confirm ownership and dates',detail:'The source does not identify a final approval date. Verify the owner before assigning work.',confidence:'recommendation',sources:[p.path,q.path]}]};
 window.opens=[];
 const rec={task_id:'obj1',title:'Verify the new career workshop schedule',status:'do-soon',scheduled_for:'2027-01-05',due:'2027-01-09',people:['Synthetic person'],subtasks:[{id:'act1',title:'Confirm room availability and staffing',status:'waiting',due:'2027-01-08'}]};
 const item={record:rec,taskFile:{path:m.folder+'/Tasks/Objective.md'},archived:false};
 const manager={workspaceService:{list:()=>[item],getById:()=>item},openHomepageObjectiveV1:id=>opens.push(['objective',id]),openHomepageActionV1:(id,_path,a)=>opens.push(['action',id,a])};
 const app={plugins:{getPlugin:()=>manager}};
 window.surface=mountHomepageSurface(document.querySelector('#fixture'),m,{mobile:innerWidth<760,onState:()=>{},onReload:async()=>{},onAction:async(a)=>opens.push([a.kind,a.path]),onMountObjectives:host=>mountSavedHomepageObjectives(host,app,m.folder)});
 };
 `,resolveDir:process.cwd()},bundle:true,write:false,format:'iife'}).outputFiles[0].text;
 const b=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXECUTABLE});
 try{
 for(const width of [320,390,740,1280]){
 const p=await b.newPage({viewport:{width,height:800}});await p.setContent('<style>body{margin:0}#fixture{height:790px;width:100%}</style><div id="fixture"></div>');await p.addStyleTag({content:fs.readFileSync('styles.css','utf8')});await p.addScriptTag({content:bundle});await p.evaluate(()=>window.mountReview());
 const section=p.locator('.fjg-homepage-objectives'),review=p.locator('.hp-analysis');
 assert.ok(await section.isVisible());assert.ok(await review.isVisible());assert.match(await review.innerText(),/Astra · High reasoning/);
 assert.ok(await p.evaluate(()=>{const d=document.querySelector('.fjg-vcc-homepage-document').shadowRoot.querySelector('.homepage-document');return d.scrollWidth<=d.clientWidth+2}));
 const source=review.locator('.analysis-sources [data-homepage-action=file]').first();await source.click();await p.waitForTimeout(50);assert.equal(await p.evaluate(()=>opens.at(-1)[0]),'file');
 await section.getByRole('button',{name:/Open objective in Objective Manager:/}).click();await section.getByRole('button',{name:/Open action in Objective Manager:/}).click();assert.deepEqual(await p.evaluate(()=>opens.slice(-2)),[['objective','obj1'],['action','obj1','act1']]);
 await p.evaluate(()=>document.querySelector('.fjg-vcc-homepage-document').shadowRoot.querySelector('.homepage-document').scrollTop=0);
 await p.screenshot({path:path.join(out,'review-'+width+'.png')});await p.close();
 }
 console.log('PASS: actual content-aware surface and canonical objective/action controls at 320, 390, 740, 1280 px; source routing, exact task route, no horizontal overflow.');
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exit(1)});
