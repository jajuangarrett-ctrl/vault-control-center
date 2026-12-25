// Real renderer and direct action handlers; synthetic inventory only.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const out=process.env.HOMEPAGE_EVIDENCE;fs.mkdirSync(out,{recursive:true});
 buildSync({stdin:{contents:`import {mountHomepageSurface} from './src/saved-homepage-surface';import {fixture} from './tests/saved-homepage-fixture';window.mountHomepageSurface=mountHomepageSurface;window.fixture=fixture;`,resolveDir:process.cwd()},bundle:true,format:'iife',outfile:path.join(out,'surface.js')});
 const bundle=fs.readFileSync(path.join(out,'surface.js'),'utf8'),styles=fs.readFileSync('styles.css','utf8');
 const results=[],baseline=[];
 for(const engine of ['chromium','webkit']){
  const browser=await (engine==='webkit'?webkit:chromium).launch({headless:true,...(engine==='chromium'?{executablePath:process.env.BROWSER_EXECUTABLE}:{} )});
  try{
   const repro=await browser.newPage();await repro.setContent('<div>Native host</div>');
   await repro.evaluate(()=>new Promise(resolve=>{window.clicks=0;const f=document.createElement('iframe');f.setAttribute('sandbox','allow-same-origin');f.onload=()=>{f.contentDocument.addEventListener('click',e=>{e.preventDefault();window.clicks++});resolve()};f.srcdoc='<a href="#folder">Program Overview</a><div id="folder">Folder</div>';document.body.append(f)}));
   await repro.frameLocator('iframe').locator('a').click();baseline.push({engine,parentHandlerCalls:await repro.evaluate(()=>window.clicks)});await repro.close();
   for(const width of [390,740,1280]){
    const mobile=width<=740,page=await browser.newPage({viewport:{width,height:900},hasTouch:mobile});const errors=[],network=[];
    page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())});
    await page.setContent('<style>:root{--background-primary:#fff;--background-secondary:#eee;--text-normal:#222;--background-modifier-border:#ccc}body{margin:0;font:14px system-ui}button{font:inherit}#app{height:900px;width:100%}</style><div id="app" class="fjg-vcc-homepage-view"></div>');
    await page.addStyleTag({content:styles});await page.addScriptTag({content:bundle});
    await page.evaluate(mobile=>{
     document.body.classList.toggle('is-mobile',mobile);window.mobile=mobile;window.actions=[];window.reloads=0;
     const m=window.fixture();m.entries.push({path:m.folder+'/Program Overview/Nested',kind:'folder',mtime:0,size:0});
     for(let i=0;i<24;i++)m.entries.push({path:m.folder+'/Synthetic '+i+'.md',kind:'file',mtime:1000,size:10});window.manifest=m;
     window.mount=(state)=>window.surface=window.mountHomepageSurface(document.getElementById('app'),m,{mobile,state,onState:s=>window.saved=s,onReload:async()=>{window.reloads++},onAction:async a=>{window.actions.push(a);await new Promise(r=>setTimeout(r,100));if(window.fail)throw Error('Fixture unavailable. Use Reload page.')}});
     window.mount();
    },mobile);
    const tap=async loc=>mobile?loc.tap():loc.click();
    const toolbar=page.locator('.fjg-vcc-homepage-navigation');
    const visible=()=>page.locator('.page').filter({visible:true});
    await tap(page.locator('#home .cards .hp-link').filter({hasText:'Program Overview'}));
    assert.equal(await visible().getAttribute('id'),'folder-Program%20Overview');
    await tap(visible().locator('.plain-links .hp-link').filter({hasText:'Nested'}));
    assert.equal(await visible().getAttribute('id'),'folder-Program%20Overview%2FNested');
    assert.equal(await toolbar.locator('[aria-current]').textContent(),'Nested');
    await tap(toolbar.getByRole('button',{name:'Program Overview',exact:true}));
    assert.equal(await visible().getAttribute('id'),'folder-Program%20Overview');
    await tap(toolbar.getByRole('button',{name:'Back',exact:true}));assert.equal(await visible().getAttribute('id'),'folder-Program%20Overview%2FNested');
    await tap(toolbar.getByRole('button',{name:'Up',exact:true}));assert.equal(await visible().getAttribute('id'),'folder-Program%20Overview');
    await tap(toolbar.getByRole('button',{name:'Home',exact:true}));
    await tap(page.locator('.start .hp-link').filter({hasText:'All files'}));
    await page.evaluate(()=>{const d=document.querySelector('.fjg-vcc-homepage-document').shadowRoot;d.querySelector('details.tree').open=true;d.querySelector('.homepage-document').scrollTop=240});
    const previous=await page.evaluate(()=>window.surface.state());assert(previous.current.top>0);
    // Native toolbar remains available while scrolled, and Back restores that position.
    await tap(toolbar.getByRole('button',{name:'Home',exact:true}));await tap(toolbar.getByRole('button',{name:'Back',exact:true}));
    assert.deepEqual(await page.evaluate(()=>window.surface.state().current),previous.current);
    await page.evaluate(()=>{const state=window.surface.state();window.surface.dispose();window.mount(state)});
    assert.deepEqual(await page.evaluate(()=>window.surface.state().current),previous.current);
    await tap(toolbar.getByRole('button',{name:'Home',exact:true}));
    await tap(page.locator('#home .cards [data-homepage-action="file"]').filter({hasText:'Program information'}));await page.waitForTimeout(150);
    assert.equal(await page.evaluate(()=>window.actions.at(-1).kind),'file');
    // Dispatch both pointerup and compatibility click, as touch browsers do.
    await page.evaluate(()=>{const b=document.querySelector('.fjg-vcc-homepage-document').shadowRoot.querySelector('.actions [data-homepage-action="refresh"]');b.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerId:1,pointerType:window.mobile?'touch':'mouse'}));b.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerId:1,pointerType:window.mobile?'touch':'mouse'}));b.click();b.click()});
    await page.waitForTimeout(150);assert.equal(await page.evaluate(()=>window.actions.filter(a=>a.kind==='refresh').length),1);
    await tap(page.locator('.topbar [data-homepage-action="customize"]'));await page.waitForTimeout(150);
    await tap(toolbar.getByRole('button',{name:'Live overview',exact:true}));await page.waitForTimeout(150);
    assert.equal(await page.evaluate(()=>window.actions.filter(a=>a.kind==='customize').length),1);assert.equal(await page.evaluate(()=>window.actions.filter(a=>a.kind==='overview').length),1);
    await page.evaluate(()=>window.fail=true);await tap(page.locator('#home .cards [data-homepage-action="file"]').filter({hasText:'Program information'}));await page.waitForTimeout(150);
    assert(await page.locator('.fjg-vcc-homepage-status').isVisible());await tap(toolbar.getByRole('button',{name:'Reload page',exact:true}));assert.equal(await page.evaluate(()=>window.reloads),1);
    if(mobile){await tap(page.locator('.nav-open'));assert(await page.locator('aside.nav').isVisible());await tap(page.locator('.nav-close'));assert(!await page.locator('aside.nav').isVisible())}
    const geometry=await page.evaluate(()=>{const d=document.querySelector('.fjg-vcc-homepage-document').shadowRoot;return {overflow:document.documentElement.scrollWidth>innerWidth||d.querySelector('.homepage-document').scrollWidth>innerWidth,iframe:document.querySelectorAll('iframe').length,links:d.querySelectorAll('a[href]').length,minHeight:Math.min(...Array.from(document.querySelectorAll('.fjg-vcc-homepage-navigation button')).filter(b=>b.getClientRects().length).map(b=>b.getBoundingClientRect().height))}});
    assert.equal(geometry.overflow,false);assert.equal(geometry.iframe,0);assert.equal(geometry.links,0);assert(geometry.minHeight>=44);
    assert.deepEqual(errors,[]);assert.deepEqual(network,[]);await page.screenshot({path:path.join(out,engine+'-'+width+'.png')});
    results.push({engine,width,touch:mobile,folders:true,breadcrumbs:true,backScrollRestore:true,remount:true,file:true,actions:true,repeatedTap:true,recovery:true,...geometry});await page.close();
   }
  }finally{await browser.close()}
 }
 fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({baseline,results},null,2));console.log(JSON.stringify({pass:true,baseline,results}));
})().catch(e=>{console.error(e);process.exitCode=1});
