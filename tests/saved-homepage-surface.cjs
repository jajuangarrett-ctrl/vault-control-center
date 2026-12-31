// Real renderer and direct action handlers; synthetic inventory only.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const out=process.env.HOMEPAGE_EVIDENCE;fs.mkdirSync(out,{recursive:true});
 // Only the host API is stubbed. The saved page, inventory checks and return callback are production code.
 const stub=path.resolve(out,'obsidian.js');
 fs.writeFileSync(stub,`export class TFile{};export class TFolder{};export class Modal{};export class SuggestModal{};export class ItemView{onPaneMenu(){}};export class Notice{constructor(message){throw Error(message)}};export const Platform={get isMobile(){return window.mobile}};export function setIcon(){};export function requestUrl(){throw Error("Network prohibited in synthetic surface test")}`);
 buildSync({stdin:{contents:`
   import {mountHomepageSurface} from './src/saved-homepage-surface';
   import {HomepageController,SavedHomepageView} from './src/saved-homepage-ui';
   import {TFile} from 'obsidian';
   import {fixture} from './tests/saved-homepage-fixture';
   Object.assign(window,{mountHomepageSurface,fixture,HomepageController,SavedHomepageView,TFile});
 `,resolveDir:process.cwd()},external:['node:*'],alias:{obsidian:stub},bundle:true,format:'iife',outfile:path.join(out,'surface.js')});
 const bundle=fs.readFileSync(path.join(out,'surface.js'),'utf8'),styles=fs.readFileSync('styles.css','utf8');
 const results=[],baseline=[];
 for(const engine of ['chromium','webkit']){
  const browser=await (engine==='webkit'?webkit:chromium).launch({headless:true,...(engine==='chromium'?{executablePath:process.env.BROWSER_EXECUTABLE}:{executablePath:process.env.WEBKIT_EXECUTABLE} )});
  try{
   const repro=await browser.newPage();await repro.setContent('<div>Native host</div>');
   await repro.evaluate(()=>new Promise(resolve=>{window.clicks=0;const f=document.createElement('iframe');f.setAttribute('sandbox','allow-same-origin');f.onload=()=>{f.contentDocument.addEventListener('click',e=>{e.preventDefault();window.clicks++});resolve()};f.srcdoc='<a href="#folder">Program Overview</a><div id="folder">Folder</div>';document.body.append(f)}));
   await repro.frameLocator('iframe').locator('a').click();baseline.push({engine,parentHandlerCalls:await repro.evaluate(()=>window.clicks)});await repro.close();
   for(const width of [390,740,1280]){
    const mobile=width<=740,page=await browser.newPage({viewport:{width,height:900},hasTouch:mobile});page.setDefaultTimeout(3000);const errors=[],network=[];
    page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())});
    await page.setContent('<style>:root{--background-primary:#fff;--background-secondary:#eee;--text-normal:#222;--background-modifier-border:#ccc}body{margin:0;font:14px system-ui}button{font:inherit}#app{height:900px;width:100%}</style><div class="workspace-leaf-content" data-type="fjg-vcc-saved-homepage"><div class="view-header" style="position:absolute;z-index:9;right:0;top:110px"><button id="left" aria-pressed="false">L</button><button id="right" aria-pressed="false">R</button></div><div id="app" class="fjg-vcc-homepage-view"></div></div>');
    await page.addStyleTag({content:styles});await page.addScriptTag({content:bundle});
    await page.evaluate(mobile=>{
     document.body.classList.toggle('is-mobile',mobile);window.mobile=mobile;window.actions=[];window.reloads=0;
     const m=window.fixture();m.entries.push({path:m.folder+'/Program Overview/Nested',kind:'folder',mtime:0,size:0});
     for(let i=0;i<24;i++)m.entries.push({path:m.folder+'/Synthetic '+i+'.md',kind:'file',mtime:1000,size:10});window.manifest=m;
     window.mount=(state)=>window.surface=window.mountHomepageSurface(document.getElementById('app'),m,{mobile,state,onState:s=>window.saved=s,onReload:async()=>{window.reloads++},onAction:async a=>{window.actions.push(a);await new Promise(r=>setTimeout(r,100));if(window.fail)throw Error('Fixture unavailable. Use Reload page.')}});
     window.mount();
    },mobile);
    const tap=async loc=>{
      if(!mobile && await loc.evaluate(b=>!!b.closest('.hp-header-hidden .fjg-vcc-homepage-navigation'))){
        await page.locator('.hp-header-toggle').click();
      }
      if(mobile && await loc.evaluate(b=>!!b.closest('.fjg-vcc-homepage-navigation[hidden]')))await page.locator('.hp-side-toggle').tap();
      return mobile?loc.tap():loc.click();
    };
    const headerButton=page.locator('.hp-header-toggle');
    const topActions=page.locator('.topbar .actions');
    assert(!await topActions.isVisible());assert.equal(await headerButton.innerText(),'Show header & tabs');
    await tap(headerButton);assert(await topActions.isVisible());
    await tap(headerButton);assert(!await topActions.isVisible());
    const toolbar=page.locator('.fjg-vcc-homepage-navigation');
    if(mobile){
      assert(!await toolbar.isVisible());
      // Duo hosts sidebar controls inside the view header, outside the plugin surface.
      await page.evaluate(()=>document.querySelectorAll('.view-header button').forEach(b=>b.onclick=()=>b.setAttribute('aria-pressed',String(b.getAttribute('aria-pressed')!=='true'))));
      for(const id of ['left','right']){
        const control=page.locator('#'+id);
        assert(await control.isVisible(),'Host sidebar control hidden: '+id);
        await control.tap();assert.equal(await control.getAttribute('aria-pressed'),'true');
        await control.tap();assert.equal(await control.getAttribute('aria-pressed'),'false');
      }
      const toggle=page.locator('.hp-side-toggle');
      // Inline All Files uses the VCC folder styles, unlike a dedicated page.
      await page.evaluate(()=>{
        const root=document.querySelector('#app');
        root.className='fjg-vcc fjg-vcc-homepage-mount';
        root.style.cssText='display:block;padding:0;height:530px;width:100%;overflow:hidden';
        document.querySelector('.fjg-vcc-homepage-surface').style.cssText='height:100%;min-height:0';
        document.querySelector('.fjg-vcc-homepage-document').shadowRoot.querySelector('.homepage-document').scrollTop=90;
      });
      const layout=()=>page.evaluate(()=>{
        const d=document.querySelector('.fjg-vcc-homepage-document');
        return [d.offsetTop,d.clientHeight,d.shadowRoot.querySelector('.homepage-document').scrollTop];
      });
      const beforeMenu=await layout();
      await toggle.tap();assert(await toolbar.isVisible());
      assert.equal(await toolbar.evaluate(el=>getComputedStyle(el).position),'absolute');
      assert.deepEqual(await layout(),beforeMenu,'Opening menu moved dashboard');
      assert.equal(await toolbar.locator(':scope > button').count(),6);
      await page.setViewportSize({width:740,height:530});
      await page.locator('#app').evaluate(e=>e.style.height='530px');
      const box=await toolbar.boundingBox();assert(box.y>=0 && box.y+box.height<=531 && box.x>350);
      await page.screenshot({path:path.join(out,engine+'-side.png')});
      await toolbar.locator('.fjg-vcc-homepage-analysis').tap();
      assert(!await toolbar.isVisible());assert.equal(await page.evaluate(()=>actions.pop().kind),'analyze');
      await page.waitForTimeout(150);
      await page.locator('#app').evaluate(e=>{e.className='fjg-vcc-homepage-view';e.style.cssText='';e.querySelector('.fjg-vcc-homepage-surface').style.cssText='';});
      await page.setViewportSize({width,height:900});await page.locator('#app').evaluate(e=>e.style.height='900px');
      await toggle.tap();
      await page.keyboard.press('Escape');assert(!await toolbar.isVisible());
      assert.deepEqual(await page.evaluate(()=>{
        const names=[],item={setSection(){return this},setIcon(){return this},setDisabled(){return this},setTitle(n){names.push(n);return this},onClick(){return this}};
        window.SavedHomepageView.prototype.onPaneMenu.call({currentSurface:window.surface},{addItem:f=>f(item)},'more-options');return names;
      }),['Back','Up','Home','Reload page','Analyze contents','Live overview']);
    }else {assert(!await toolbar.isVisible());await tap(headerButton);assert(await toolbar.isVisible());}
    const visible=()=>page.locator('.page').filter({visible:true});
    await tap(page.locator('#home .cards .hp-link').filter({hasText:'Program Overview'}));
    assert.equal(await visible().getAttribute('id'),'folder-Program%20Overview');
    await tap(visible().locator('.plain-links .hp-link').filter({hasText:'Nested'}));
    assert.equal(await visible().getAttribute('id'),'folder-Program%20Overview%2FNested');
    assert.equal(await toolbar.locator('[aria-current]').textContent(),'Nested');
    await tap(toolbar.getByRole('button',{includeHidden:true,name:'Program Overview',exact:true}));
    assert.equal(await visible().getAttribute('id'),'folder-Program%20Overview');
    await tap(toolbar.getByRole('button',{includeHidden:true,name:'Back',exact:true}));assert.equal(await visible().getAttribute('id'),'folder-Program%20Overview%2FNested');
    await tap(toolbar.getByRole('button',{includeHidden:true,name:'Up',exact:true}));assert.equal(await visible().getAttribute('id'),'folder-Program%20Overview');
    await tap(toolbar.getByRole('button',{includeHidden:true,name:'Home',exact:true}));
    await tap(page.locator('.start .hp-link').filter({hasText:'All files'}));
    await page.evaluate(()=>{const d=document.querySelector('.fjg-vcc-homepage-document').shadowRoot;d.querySelector('details.tree').open=true;d.querySelector('.homepage-document').scrollTop=240});
    const previous=await page.evaluate(()=>window.surface.state());assert(previous.current.top>0);
    // Native toolbar remains available while scrolled, and Back restores that position.
    await tap(toolbar.getByRole('button',{includeHidden:true,name:'Home',exact:true}));await tap(toolbar.getByRole('button',{includeHidden:true,name:'Back',exact:true}));
    assert.deepEqual(await page.evaluate(()=>window.surface.state().current),previous.current);
    await page.evaluate(()=>{const state=window.surface.state();window.surface.dispose();window.mount(state)});
    assert.deepEqual(await page.evaluate(()=>window.surface.state().current),previous.current);
    await tap(toolbar.getByRole('button',{includeHidden:true,name:'Home',exact:true}));
    await tap(page.locator('#home .cards [data-homepage-action="file"]').filter({hasText:'Program information'}));await page.waitForTimeout(150);
    assert.equal(await page.evaluate(()=>window.actions.at(-1).kind),'file');
    // Dispatch both pointerup and compatibility click, as touch browsers do.
    await page.evaluate(()=>{const b=document.querySelector('.fjg-vcc-homepage-document').shadowRoot.querySelector('.actions [data-homepage-action="refresh"]');b.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerId:1,pointerType:window.mobile?'touch':'mouse'}));b.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerId:1,pointerType:window.mobile?'touch':'mouse'}));b.click();b.click()});
    await page.waitForTimeout(150);assert.equal(await page.evaluate(()=>window.actions.filter(a=>a.kind==='refresh').length),1);
    if(!await topActions.isVisible())await tap(headerButton);
    await tap(page.locator('.topbar [data-homepage-action="customize"]'));await page.waitForTimeout(150);
    await tap(toolbar.getByRole('button',{includeHidden:true,name:'Live overview',exact:true}));await page.waitForTimeout(150);
    assert.equal(await page.evaluate(()=>window.actions.filter(a=>a.kind==='customize').length),1);assert.equal(await page.evaluate(()=>window.actions.filter(a=>a.kind==='overview').length),1);
    await page.evaluate(()=>window.fail=true);await tap(page.locator('#home .cards [data-homepage-action="file"]').filter({hasText:'Program information'}));await page.waitForTimeout(150);
    assert(await page.locator('.fjg-vcc-homepage-status').isVisible());await tap(toolbar.getByRole('button',{includeHidden:true,name:'Reload page',exact:true}));assert.equal(await page.evaluate(()=>window.reloads),1);
    if(mobile){await tap(page.locator('.nav-open'));assert(await page.locator('aside.nav').isVisible());await tap(page.locator('.nav-close'));assert(!await page.locator('aside.nav').isVisible())}
    const geometry=await page.evaluate(()=>{const d=document.querySelector('.fjg-vcc-homepage-document').shadowRoot;return {overflow:document.documentElement.scrollWidth>innerWidth||d.querySelector('.homepage-document').scrollWidth>innerWidth,iframe:document.querySelectorAll('iframe').length,links:d.querySelectorAll('a[href]').length,minHeight:Math.min(...Array.from(document.querySelectorAll('.fjg-vcc-homepage-navigation button')).filter(b=>b.getClientRects().length).map(b=>b.getBoundingClientRect().height))}});
    assert.equal(geometry.overflow,false);assert.equal(geometry.iframe,0);assert.equal(geometry.links,0);assert(geometry.minHeight>=44);
    assert.deepEqual(errors,[]);assert.deepEqual(network,[]);await page.screenshot({path:path.join(out,engine+'-'+width+'.png')});
    await page.evaluate(()=>{
     window.surface.dispose();
     const host=document.getElementById('app'),m=window.manifest;
     const folder=m.folder+'/Program Overview/Nested';
     for(const name of ['Test.md','Test.docx','Test.pdf','Test.html'])m.entries.push({path:folder+'/'+name,kind:'file',mtime:1000,size:12});
     const files=m.entries.filter(e=>e.kind==='file').map(e=>Object.assign(new window.TFile(),e));
     const owner={view:Object.assign(Object.create(window.SavedHomepageView.prototype),{page:m.page,containerEl:host})};
     const preview=document.body.appendChild(document.createElement('section'));
     preview.id='preview';preview.hidden=true;const back=preview.appendChild(document.createElement('button'));back.textContent='Back to saved homepage';
     window.previews=[];
     const workspace={getLeavesOfType:()=>[owner],revealLeaf:async l=>{if(l!==owner)throw Error('wrong leaf');host.style.display='';preview.hidden=true},setActiveLeaf:l=>{window.homeActive=l===owner}};
     const plugin={app:{workspace,vault:{getName:()=>m.vault,getAbstractFileByPath:p=>files.find(f=>f.path===p)}},
      previewHomepageFile:async(file,source)=>{
       window.previews.push(file.path);window.homeActive=false;
       host.style.display='none';preview.hidden=false;back.onclick=()=>source.back();return true;
      }};
     const controller=new window.HomepageController(plugin);
     window.surface=controller.surface(host,{manifest:m},owner);
    });
    page.setDefaultTimeout(4000);
    const previewBack=page.locator('#preview button');
    await tap(page.locator('#home .cards .hp-link').filter({hasText:'Program Overview'}));
    await tap(visible().locator('.plain-links .hp-link').filter({hasText:'Nested'}));
    assert.deepEqual(await page.evaluate(()=>window.previews),[], 'folder tap opened a file underneath');
    for(const name of ['Test.md','Test.docx','Test.pdf','Test.html','Test.md']){
     await tap(visible().locator('[data-homepage-action=file]').filter({hasText:name}));
     await previewBack.waitFor({state:'visible'});
     assert.equal(await page.evaluate(()=>window.previews.at(-1)),'Programs/Example/Program Overview/Nested/'+name);
     await tap(previewBack);
     assert(await page.evaluate(()=>window.homeActive));
     assert.equal(await visible().getAttribute('id'),'folder-Program%20Overview%2FNested');
    }
    await tap(toolbar.getByRole('button',{includeHidden:true,name:'Home',exact:true}));
    await tap(page.locator('.start .hp-link').filter({hasText:'All files'}));
    const before=await page.evaluate(()=>{
     const d=document.querySelector('.fjg-vcc-homepage-document').shadowRoot;
     d.querySelector('details.tree').open=true;d.querySelector('.homepage-document').scrollTop=205;
     const state=window.surface.state();const b=d.querySelector('#all-files [data-homepage-action=file]');b.click();b.click();return state;
    });
    assert(before.current.top>0);
    await tap(previewBack);
    assert.deepEqual(await page.evaluate(()=>window.surface.state()),before);
    assert.equal(await page.evaluate(()=>window.previews.length),6);
    assert.equal(page.context().pages().length,1);
    assert.deepEqual(errors,[]);assert.deepEqual(network,[]);
    results.push({engine,width,touch:mobile,controllerReturn:true,previewRequests:6,folders:true,breadcrumbs:true,backScrollRestore:true,remount:true,file:true,actions:true,repeatedTap:true,recovery:true,...geometry});await page.close();
   }
  }finally{await browser.close()}
 }
 fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({baseline,results},null,2));console.log(JSON.stringify({pass:true,baseline,results}));
})().catch(e=>{console.error(e);process.exitCode=1});
