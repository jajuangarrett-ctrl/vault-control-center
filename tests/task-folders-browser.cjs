// Local regression using production navigation, renderers, vault event registration and CSS.
// PLAYWRIGHT_CORE_PATH and VCC_BROWSER_BIN can point to existing local tooling.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const esbuild = require("esbuild");
const { resolve } = require("node:path");
const duoSource = process.env.VCC_DUO_SOURCE;
const talkContextOnly = Boolean(process.env.VCC_TALK_CONTEXT_ONLY);
if (talkContextOnly && !duoSource) throw Error("The talk context test needs VCC_DUO_SOURCE.");
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");

const obsidianMock = `
export class App {}
export class Menu {}

export class WorkspaceLeaf {}
export class Component {
  unload() {}
  registerDomEvent(target,event,fn){target.addEventListener(event,fn);}
}
export class ItemView {
  constructor(leaf) {
    this.app=leaf.app;
    this.leaf=leaf;
    this.contentEl=leaf.contentEl;
    this.containerEl=leaf.contentEl;
  }
  registerDomEvent(target,event,fn) { target.addEventListener(event,fn); }
  registerEvent() {}
  addChild(component){return component;}
  removeChild() {}
  getState() {return {};}
  async setState() {}
}
export class MarkdownView extends ItemView {}
export class FileView extends ItemView {}
export class WorkspaceMobileDrawer { collapsed=true; collapse(){this.collapsed=true;} }
export class Modal {
 constructor(app){this.app=app;this.containerEl=document.createElement('div');this.containerEl.className='modal-container';
 this.modalEl=this.containerEl.createDiv({cls:'modal'});this.titleEl=this.modalEl.createEl('h2');this.contentEl=this.modalEl.createDiv();}
 open(){document.body.append(this.containerEl);this.onOpen?.();}
 close(){this.containerEl.remove();this.onClose?.();}
}
export class TFolder { constructor(path){this.path=path;this.name=path.split('/').pop();this.children=[];} isRoot(){return this.path==='/';} }
export class TFile {
  constructor(path) {
    this.path=path;this.name=path.split('/').pop();this.basename=this.name.replace(/\\..+$/, '');
    this.extension=this.name.split('.').pop();
    this.stat={size:120,mtime:1000,ctime:900};
  }
}
export class Vault {}
export class FuzzySuggestModal {}
export class Notice { constructor(text) { window.notices.push(text); } }
export class PluginSettingTab {}
export class SecretComponent {}
export class Setting {}
export class Plugin {
  constructor(app) {this.app=app;}
  async loadData() { return JSON.parse(sessionStorage.getItem("fixture-settings") || "{}"); }
  async saveData(value) { sessionStorage.setItem("fixture-settings", JSON.stringify(value)); }
  registerView() {}
  addRibbonIcon() {}
  addCommand() {}
  addSettingTab() {}
  registerEvent() {}
}
export const Platform={isMobile:location.hash==='#mobile',isDesktopApp:false};
export const MarkdownRenderer={render:async(app,text,el)=>{el.textContent=text;}};
export const setIcon=(el,name)=>{el.dataset.icon=name;};
export const normalizePath=(path)=>path;
export const parseLinktext=(path)=>({path,subpath:''});
export const getFrontMatterInfo=()=>({contentStart:0});
export const requestUrl=async()=>{throw new Error('Network disabled in fixture');};
`;

const harness = `
${duoSource ? `import { VaultVoiceModal as RealDuoVoice } from ${JSON.stringify(resolve(duoSource, "src/live/modal.ts"))}; import { VaultVoiceView } from ${JSON.stringify(resolve(duoSource, "src/live/desktop-view.ts"))}; import { VaultVoiceSidebarView } from ${JSON.stringify(resolve(duoSource, "src/live/sidebar-view.ts"))};` : ""}
import VaultControlCenterPlugin from './src/plugin';
import {VaultControlCenterView} from './src/view';
import {TFile,TFolder,Platform, WorkspaceMobileDrawer} from 'obsidian';
const duoVoiceClass = ${duoSource ? "RealDuoVoice" : "undefined"};
const contextTest = ${talkContextOnly};
const create=(parent,tag,{cls,text,attr,href,type,placeholder}={})=>{
  const el=document.createElement(tag);
  if (cls) el.className=cls;
  if (text) el.textContent=text;
  if (href) el.setAttribute("href",href);
  if (type) el.setAttribute("type",type);
  if (placeholder) el.setAttribute("placeholder",placeholder);
  for(const [k,v] of Object.entries(attr||{})) el.setAttribute(k,v);
  parent.append(el);
  return el;
};
Object.assign(HTMLElement.prototype,{
  createEl(tag,opts){return create(this,tag,opts);},
  createDiv(opts){return create(this,'div',opts);},
  createSpan(opts){return create(this,'span',opts);},
  addClass(...classes){this.classList.add(...classes);},
  removeClass(...classes){this.classList.remove(...classes);},
  empty(){this.replaceChildren();},
  setText(text){this.textContent=text;},
  isShown(){return !this.hidden;},
  toggleClass(name,force){this.classList.toggle(name,force);},
  appendText(text){this.append(text);},
  setAttr(name,value){this.setAttribute(name,value);},
});
document.body.classList.toggle('is-mobile',Platform.isMobile);
window.notices=[];
const commandInvocations=[];
const enabledVoiceProviders=new Set();
const providerVersions=new Map();
const voiceLaunches=[],revealInvocations=[];
let commandFailure='', realDuoVoice, pendingReveal, delayNativeReveal=false;
let useRealDuo = false;

const entries=new Map();
const folder=path=>{
  const e=new TFolder(path);
  Object.defineProperty(e,'children',{get:()=>[...entries.values()].filter(item=>item!==e && item.path.slice(0,Math.max(0,item.path.lastIndexOf('/'))) === (e.isRoot()?'':e.path))});
  Object.defineProperty(e,"parent",{get:()=>path==="/" ? null : entries.get(e.path.slice(0,e.path.lastIndexOf("/"))) || entries.get("/")});
  entries.set(path,e);return e;
};
const file=path=>{const e=new TFile(path);Object.defineProperty(e,"parent",{get:()=>entries.get(e.path.substring(0,e.path.lastIndexOf("/"))) || entries.get("/")});entries.set(path,e);return e;};
const inbox='08 Tasks/Inbox/Files';
const program='02 Programs/CalWORKs/CalWORKs Tasks';
const whitespaceRoot='03 Areas/Operations/Teaching ';
if(location.search.includes('exact-path')) {
  folder(whitespaceRoot);
  folder(whitespaceRoot+'/Winter');
  file(whitespaceRoot+'/Winter/Exact path.md');
  folder(whitespaceRoot.trimEnd());
  folder(whitespaceRoot.trimEnd()+'/Winter');
  file(whitespaceRoot.trimEnd()+'/Winter/Exact path.md');
}
const child=program+'/2026';
const taskContainer='03 Areas/Operations/Operations Tasks';
const event=taskContainer+'/Spring Workshop Tasks 2030';
const eventFiles=event+'/Files';
const subtasks=eventFiles+'/Subtasks';
const duplicate='03 Areas/Recruitment/CalWORKs Tasks';
for(const path of ['08 Tasks','08 Tasks/Inbox',inbox,'08 Tasks/Inbox/New Tasks','08 Tasks/Archive/Older Tasks','Subtasks',event,eventFiles,subtasks,taskContainer,'02 Programs','02 Programs/CalWORKs',program,child,'03 Areas/Operations','03 Areas/Recruitment',duplicate,'Elsewhere/MyTasks','Elsewhere/Task','.obsidian/Secret Tasks']) folder(path);
const liveTasks='02 Programs/Example/Outreach/Tasks';
const otherTasks='02 Programs/Example/Outreach Tasks';
const oldTasks='Artifacts/Deprecated/Archive/Retired/Tasks';
const stagedTasks='Artifacts/Tool/Migration/2030-06-01/staging/08 Tasks';
for(const path of [liveTasks,otherTasks,oldTasks,stagedTasks,stagedTasks+'/Inbox/Files',stagedTasks+'/Copied Tasks','Copies/Example Vault/08 tasks','Copies/Example Vault/08 tasks/Other Tasks']) folder(path);
file(liveTasks+'/Active work.md');
file(otherTasks+'/Different work.md');
file(oldTasks+'/Retired work.md');
file(inbox+'/Capture.md');
file(child+'/Plan.md');
file(subtasks+'/Prepare slides.md');
file(eventFiles+'/Parent file.md');
const fixtureRoot=folder('/');
for(const path of ['00 Inbox','01 Daily Notes','03 Areas','Artifacts','Artifacts/Project 11','Artifacts/Project 2','Wiki','tmp','Empty','Credentials','Users','copilot','+','Artifacts/.private']) folder(path);
file('Root note.md');
file('api_keys.txt');
file('Artifacts/Project 2/Report.txt');
file('Artifacts/Project 2/Schedule and Office Adjustments for the Student Support Services Weekly Workshop.md');
file('Artifacts/Project 2/Attachment.zip');
file('Artifacts/.private/Hidden.txt');
const testRecruitment='03 Areas/Recruitment', testChild=testRecruitment+'/Hiring', testOther='03 Areas/Operations';
if(contextTest){
 folder(testChild);file(testRecruitment+'/Recruitment Folder.md');file(testRecruitment+'/Sibling.md');file(testChild+'/Deep note.md');file(testOther+'/Recruitment Folder.md');file(testOther+'/Other note.md');
}
const handlers=new Map();
const on=(event,fn)=>{if(!handlers.has(event))handlers.set(event,[]);handlers.get(event).push(fn);return {};};
const emit=(event,...args)=>{for(const cb of handlers.get(event)||[])cb(...args);};
const leaves=[];
const nativeRoot={};
const nativeCanvas=document.querySelector('#native-note');
const noteLeaf=path=>({getRoot:()=>nativeRoot,getViewState:()=>({type:'markdown',state:{file:path}})});
const nativeNote=noteLeaf('Root note.md');
const differentNote=noteLeaf('Different fixture.md');
const workspace={
  on,trigger:emit,onLayoutReady:fn=>fn(),rootSplit:nativeRoot,containerEl:document.querySelector('#workspace'),
  leftSplit:new WorkspaceMobileDrawer(),rightSplit:new WorkspaceMobileDrawer(),
  getLeavesOfType:type=>leaves.filter(leaf=>leaf.getViewState().type===type),
  iterateRootLeaves:visit=>leaves.filter(leaf=>leaf.getRoot()===nativeRoot).forEach(visit),
  getMostRecentLeaf:()=>leaf,requestSaveLayout:()=>{},
  getLastOpenFiles:()=>{throw Error('Talk to Vault must not use recent history to pick a note');},
  getActiveViewOfType:()=>null,
  getActiveFile:()=>entries.get(workspace.activeLeaf?.getViewState().state?.file),
  getLeaf:()=>{throw Error('Talk to Vault must not create a new native leaf');},
  async revealLeaf(leaf){
    revealInvocations.push(leaf.getViewState().state?.file ?? 'home');
    if(delayNativeReveal && leaf===nativeNote){
      delayNativeReveal=false;
      await new Promise(resolve=>{pendingReveal=resolve;});
      pendingReveal=undefined;
      return;
    }
    workspace.setActiveLeaf(leaf,{focus:false});
  },
  setActiveLeaf(leaf,options){
    if(options?.focus)throw Error('Talk to Vault must not force editor focus');
    workspace.activeLeaf=leaf;
    const path=leaf.getViewState().state?.file;
    document.querySelector('#host').hidden=!!path;
    nativeCanvas.hidden=!path;
    nativeCanvas.textContent=path||'';
    emit('active-leaf-change',leaf);
  },
};
const app={
  commands:{commands:{},executeCommandById(id){
    commandInvocations.push(id);
    if(id===commandFailure)throw new Error('Provider launch error');
    if(!enabledVoiceProviders.has(id))return false;
    voiceLaunches.push({id,active:workspace.activeLeaf?.getViewState().state?.file || 'home'});
    if(useRealDuo && duoVoiceClass && id==='fjg-file-focus-duo:talk-to-vault'){
      const provider={
        settings:{liveApiKey:'',liveBackendModel:'fixture'},
        resolveVoiceApiKey:()=>{throw Error('Opening Talk to Vault must not read credentials');}
      };
      realDuoVoice=new duoVoiceClass(app,provider,{folder:'',note:''},()=>{realDuoVoice=undefined;});
      realDuoVoice.openResponsive();
    }
    return true;
  }},
  plugins:{getPlugin(id){
    if(contextTest && id==='vault-control-center') return plugin;
    if(contextTest && id==='fjg-file-focus-duo') return {
      openVaultVoice(selection){mountHosted(selection);},
      openFolderVoice(selection){mountHosted(selection);return true;},
    };
    return providerVersions.has(id)?{manifest:{version:providerVersions.get(id)}}:null;
  }},
  metadataCache:{getFileCache:()=>null,getFirstLinkpathDest:()=>null},
  workspace,
  vault:{on,getName:()=> 'Synthetic vault', getRoot:()=>fixtureRoot, getFiles:()=>[...entries.values()].filter(e=>e instanceof TFile),
    getAllLoadedFiles:()=>[...entries.values()], configDir:'.obsidian',
    getMarkdownFiles:()=>[...entries.values()].filter(e=>e instanceof TFile && e.extension==="md"),
    getAbstractFileByPath:path=>entries.get(path),
    getFileByPath:path=>entries.get(path) instanceof TFile ? entries.get(path) : null,
    getFolderByPath:path=>entries.get(path) instanceof TFolder ? entries.get(path) : null,
    cachedRead:async e=>'Fixture preview of '+e.basename,
    read:async e=>'Fixture preview of '+e.basename,
    async createFolder(path){if(entries.has(path))throw Error('File already exists');const entry=folder(path);emit('create',entry);return entry;},
    adapter:{exists:async path=>entries.has(path),read:async()=>'',stat:async()=>null,getFullPath:path=>"/Fixture Vault/"+path},
  },
};
const plugin=new VaultControlCenterPlugin(app);
const leaf={
  app,contentEl:document.querySelector('#host'),getRoot:()=>nativeRoot,
  getViewState:()=>({type:leaf.view.getViewType(),state:{}})
};
const view=new VaultControlCenterView(leaf,plugin);
leaf.view=view;leaves.push(leaf,nativeNote,differentNote);workspace.activeLeaf=leaf;
let hosted, sidebar, folderScopeSelection, keyCalls=0;
const fakeProvider={settings:{liveApiKey:'',liveBackendModel:'fixture'},resolveVoiceApiKey:async()=>{keyCalls++;throw Error('No API calls in this fixture');}};
const fakeSession={active:true,selectedNote(){},currentNote(){},end(){},dispose(){}};
function newChatLeaf(id) {
  const element=document.createElement('aside');element.id=id;document.body.append(element);
  return {app,contentEl:element,getRoot:()=>({}),getViewState:()=>({type:'fixture-chat'}),detach:()=>element.remove()};
}
function mountHosted(selection){
  folderScopeSelection=selection;
  if(Platform.isMobile){
    hosted=new duoVoiceClass(app,fakeProvider,selection,()=>{});
    hosted.openResponsive();
  } else {
    const chatLeaf=newChatLeaf('hosted-chat');
    hosted=new VaultVoiceView(chatLeaf,fakeProvider,()=>{});
    hosted.attachConversation(leaf,selection);
  }
}
function showFixtureSource(chat,path,search=false){
  const panel=chat.panel||chat;
  panel.session=fakeSession;
  if(search) {
    const result={matches:[{path,excerpt:'Fixture result'}, {path:testOther+'/Other note.md',excerpt:'Other'}],total_matches:2,coverage:'Synthetic results',next_offset:null};
    panel.showResults(result,{query:'Recruitment',folder:'',mode:'contents',offset:0},fakeSession,{execute:async()=>{}});
  } else panel.addSource(path);
}

(async()=>{
  await plugin.onload();
  await view.onOpen();
  window.fixture={
    create(path){emit('create',folder(path));},
    async goHome(){await view.goHome();},
    showHostedSource(path,search=false){showFixtureSource(hosted,path,search);},
    showSidebarSource(path,search=false){
      if(!sidebar){sidebar=new VaultVoiceSidebarView(newChatLeaf('sidebar-chat'),fakeProvider);void sidebar.onOpen();}
      showFixtureSource(sidebar,path,search);
    },
    async folderScope(path){await view.goHome();plugin.openTalkToFolder(leaf,path);},
    async ordinaryPreview(path){return plugin.companionBridge.preview(leaf,entries.get(path));},
    async navigatorPreview(path){return plugin.companionBridge.previewFromNavigator(leaf,entries.get(path));},
    currentFolderContext(){return {route:view.route,folder:view.allFilesFolderPath,preview:view.activePreviewFile?.path,keys:keyCalls,tabs:leaves.length};},
    pathExists(path){return entries.has(path);},
    async scopedPreview(path){return folderScopeSelection.previewResult(path);},
    moveFolder(path){this.move(path,path+' Moved');},
    async reveal(path){await view.closePreview({restoreFocus:false});return plugin.companionBridge.reveal(leaf,entries.get(path));},
    closeChat(){hosted?.shutdown();document.getElementById('hosted-chat')?.remove();sidebar?.shutdown();document.getElementById('sidebar-chat')?.remove();hosted=sidebar=undefined;},

    voiceProviders(ids,failure='',versions={}){
      enabledVoiceProviders.clear();ids.forEach(id=>enabledVoiceProviders.add(id));
      app.commands.commands=Object.fromEntries(ids.map(id=>[id,{}]));
      providerVersions.clear();Object.entries(versions).forEach(([id,version])=>providerVersions.set(id,version));
      commandFailure=failure;commandInvocations.length=0;window.notices.length=0;
      voiceLaunches.length=0;revealInvocations.length=0;useRealDuo=false;
    },
    voiceResult(){return {calls:[...commandInvocations], notices:[...window.notices]};},
    voiceHandoff(){return {launches:[...voiceLaunches],reveals:[...revealInvocations],active:workspace.activeLeaf?.getViewState().state?.file || 'home'};},
    async visitPriorNoteThenHome(){workspace.setActiveLeaf(nativeNote,{focus:false});await plugin.openDashboard();revealInvocations.length=0;},
    returnHome(){workspace.setActiveLeaf(leaf,{focus:false});},
    visitOther(){workspace.setActiveLeaf(differentNote,{focus:false});},
    delayVoiceReveal(){delayNativeReveal=true;},
    hasPendingReveal(){return Boolean(pendingReveal);},
    finishReveal(){pendingReveal?.();},
    narrowVoiceRoot(width){document.querySelector('.workspace-split').style.maxWidth=width?width+'px':'';},
    enableRealDuo(){useRealDuo=true;},
    restoreOldTaskSelection(){return view.setState({route:'task-folders',selectedTaskFolderPath:subtasks,selectedTaskSubfolderPath:subtasks},{});},
    selectedTaskPath(){return view.getState().selectedTaskSubfolderPath;},
    setAllFilesFolder(path){return view.setState({route:'all-files',allFilesFolderPath:path},{});},
    move(oldPath,newPath){
      const root=entries.get(oldPath);
      for(const [p,e] of [...entries]) if(p===oldPath||p.startsWith(oldPath+'/')){
        entries.delete(p);e.path=newPath+p.slice(oldPath.length);
        if(p===oldPath)e.name=newPath.split('/').pop();
        entries.set(e.path,e);
      }
      emit('rename',root,oldPath);
    },
    delete(path){const e=entries.get(path);entries.delete(path);emit('delete',e);},
  };
})().catch(error=>{console.error(error);setTimeout(()=>{throw error;},0);});
`;

const build = async () => (await esbuild.build({
  stdin:{ contents:harness, resolveDir:process.cwd(), loader:"ts" },
  platform:"browser", bundle:true, write:false,
  external:["electron","node:*","path","fs","child_process","os"],
  plugins:[{name:"obsidian-fixture",setup(build){
    build.onResolve({filter:/^obsidian$/},()=>({path:"obsidian",namespace:"mock"}));
    build.onLoad({filter:/.*/,namespace:"mock"},()=>({contents:obsidianMock,loader:"js"}));
  }}],
})).outputFiles[0].text;

async function main() {
  const bundle = await build();
  const browser = await chromium.launch({ executablePath: process.env.VCC_BROWSER_BIN,
    args:["--disable-background-networking","--disable-component-update","--disable-sync","--host-resolver-rules=MAP * ~NOTFOUND"] });
  try {
    for (const [width,mobile] of [[320,true],[386,true],[867,true],[1050,false]]) {
      const page = await browser.newPage({viewport:{width,height:700},hasTouch:mobile});
      await page.route("**/*",route=>route.request().url().startsWith("http://vcc-task-folders.test")
        ? route.fulfill({contentType:"text/html",body:"<!doctype html><html><body><div id='workspace'><div class='workspace-split mod-root'><div id='host' class='view-content'></div><article id='native-note' hidden></article></div></div></body></html>"})
        : route.abort());
      await page.goto(`http://vcc-task-folders.test/${process.env.VCC_EXACT_PATH_ONLY?"?exact-path":""}${mobile?"#mobile":""}`);
      page.setDefaultTimeout(5000);
      const errors=[];
      page.on("pageerror",error=>{errors.push(error.message);if(talkContextOnly)console.error(error.stack);});
      if(talkContextOnly)page.on("console",message=>{if(message.type()==="error")console.error(message.text());});
      await page.addStyleTag({content:readFileSync("styles.css","utf8")});
      if(duoSource)await page.addStyleTag({content:readFileSync(resolve(duoSource,"styles.css"),"utf8")});
      await page.addStyleTag({content:"html,body{margin:0;height:100%;width:100%;}#workspace,.workspace-split,#host{height:100%;width:100%;}.workspace-split{display:flex;box-sizing:border-box;}#native-note{flex:1 1 auto;min-width:0;}#host[hidden],#native-note[hidden]{display:none!important;}"});
      await page.addScriptTag({content:bundle});
      await page.waitForFunction(()=>Boolean(window.fixture));
      await page.evaluate(()=>{
        window.copiedPaths=[];
        Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:async text=>window.copiedPaths.push(text)}});
      });
      const activate=locator=>mobile?locator.tap():locator.click();
      const tabs=page.getByRole("tablist",{name:"Dashboard views"});
      const tasks=tabs.getByRole("tab",{name:"Tasks",exact:true});
      if (talkContextOnly) {
        const recruitment="03 Areas/Recruitment", target=recruitment+"/Recruitment Folder.md", sibling=recruitment+"/Sibling.md";
        const other="03 Areas/Operations", otherTarget=other+"/Recruitment Folder.md", deep=recruitment+"/Hiring/Deep note.md";
        const checkFolder=async(path,file,siblingPath)=>{
          await page.waitForFunction(({path,file})=>fixture.currentFolderContext().folder===path&&fixture.currentFolderContext().preview===file&&fixture.currentFolderContext().route==="all-files",{path,file});
          assert.ok(await page.locator(".fjg-vcc-folder-heading").filter({hasText:path.split("/").pop()}).count(),"Correct folder heading missing");
          assert.ok(await page.locator(`[data-file-path="${file}"].is-selected`).count(),"Selected result not highlighted");
          if(siblingPath) assert.ok(await page.locator(`[data-file-path="${siblingPath}"]`).count(),"Sibling file missing");
          assert.match(await page.locator(".fjg-vcc-preview-pane").textContent(),/Fixture preview of/);
          const geometry=await page.evaluate(()=>{
            const root=document.querySelector(".fjg-vcc");
            const region=root.querySelector(".fjg-vcc-content");
            const pane=root.querySelector(".fjg-vcc-preview-pane");
            return {width:root.getBoundingClientRect().width,mode:root.dataset.previewMode,left:region.getBoundingClientRect().left,right:pane.getBoundingClientRect().left};
          });
          if(geometry.width>=760) assert.ok(geometry.mode==="split"&&geometry.right>geometry.left,"Wide layout lost left/right split");
          else assert.equal(geometry.mode,"overlay");
          assert.equal((await page.evaluate(()=>fixture.currentFolderContext())).tabs,3);
        };
        await page.evaluate(()=>fixture.goHome());
        await activate(page.getByRole("button",{name:"Talk to Vault",exact:true}));
        // Inject only the synthetic tool result; click the real provider's search result.
        await page.evaluate(({path,search})=>fixture.showHostedSource(path,search),{path:target,search:!mobile});
        await activate(page.getByRole(mobile?"button":"link",{name:(mobile?"Open source ":"Open ")+target,exact:true}));
        await checkFolder(recruitment,target,sibling);
        await page.evaluate(()=>fixture.closeChat());
        await page.evaluate(()=>fixture.goHome());
        await page.evaluate(path=>fixture.showSidebarSource(path,true),otherTarget);

        await activate(page.getByRole("link",{name:"Open "+otherTarget,exact:true}));
        await checkFolder(other,otherTarget,other+"/Other note.md");
        // The next source from a different folder must not retain the old context.
        await page.evaluate(path=>fixture.showSidebarSource(path),deep);
        await activate(page.getByRole("button",{name:"Open source "+deep,exact:true}));
        await checkFolder(recruitment+"/Hiring",deep);
        await page.evaluate(()=>fixture.showSidebarSource("03 Areas/Recruitment/Missing.md"));
        await activate(page.getByRole("button",{name:"Open source 03 Areas/Recruitment/Missing.md",exact:true}));
        await page.locator("#sidebar-chat").getByText("The source note could not be opened.",{exact:true}).waitFor();
        await checkFolder(recruitment+"/Hiring",deep);
        await page.evaluate(()=>fixture.closeChat());
        // Scoped chat retains its own permission boundary after the navigation change.
        await page.evaluate(path=>fixture.folderScope(path),recruitment);
        assert.equal(await page.evaluate(path=>fixture.scopedPreview(path),otherTarget),false);
        assert.equal(await page.evaluate(path=>fixture.scopedPreview(path),deep),true);
        await checkFolder(recruitment+"/Hiring",deep);
        await page.evaluate(()=>fixture.closeChat());
        await page.evaluate(()=>fixture.goHome());
        await page.evaluate(path=>fixture.ordinaryPreview(path),target);
        assert.equal((await page.evaluate(()=>fixture.currentFolderContext())).route,"home","Ordinary preview must not change Home");
        await page.evaluate(path=>fixture.navigatorPreview(path),target);
        await checkFolder(recruitment,target,sibling);
        await page.evaluate(()=>fixture.reveal("03 Areas"));
        const section=page.locator('.fjg-vcc-live-subfolder[data-folder-path="03 Areas/Recruitment"]');
        await activate(section.locator(":scope > .fjg-vcc-live-folder-controls > .fjg-vcc-live-folder-toggle"));
        const tools=section.locator(":scope > .fjg-vcc-live-folder-content > .fjg-vcc-live-folder-tools");
        const buttonNames=await tools.locator("button").evaluateAll(buttons=>buttons.map(b=>b.textContent));
        assert.deepEqual(buttonNames.slice(0,3),["New note","New folder","Talk to Folder"]);
        await activate(tools.getByRole("button",{name:"New folder",exact:true}));
        const modal=page.locator('.modal-container').last(), input=modal.locator('input');
        assert.match(await modal.textContent(),/Create in: 03 Areas\/Recruitment/);
        await input.fill("hIrInG");
        await activate(modal.getByRole("button",{name:"Create folder",exact:true}));
        await modal.locator('[role="alert"]').filter({hasText:"already exists"}).waitFor();
        await input.fill("../Invalid");
        await activate(modal.getByRole("button",{name:"Create folder",exact:true}));
        await modal.locator('[role="alert"]').filter({hasText:"without slashes"}).waitFor();
        await input.fill("Credentials");
        await activate(modal.getByRole("button",{name:"Create folder",exact:true}));
        await modal.locator('[role="alert"]').filter({hasText:"hidden"}).waitFor();
        await input.fill("New Hiring Round");
        await activate(modal.getByRole("button",{name:"Create folder",exact:true}));
        await page.waitForFunction(path=>fixture.pathExists(path),recruitment+"/New Hiring Round");
        await section.locator('[data-folder-path="03 Areas/Recruitment/New Hiring Round"]').waitFor({state:"visible"});
        assert.ok(!await page.evaluate(()=>fixture.pathExists("03 Areas/New Hiring Round")));
        // Cancel leaves nothing behind.
        await activate(tools.getByRole("button",{name:"New folder",exact:true}));
        await page.locator('.modal-container').last().locator('input').fill("Cancelled");
        await activate(page.locator('.modal-container').last().getByRole("button",{name:"Cancel",exact:true}));
        assert.ok(!await page.evaluate(path=>fixture.pathExists(path),recruitment+"/Cancelled"));
        // If a parent changes while a dialog is open, do not create in the wrong location.
        await activate(tools.getByRole("button",{name:"New folder",exact:true}));
        await page.locator('.modal-container').last().locator('input').fill("Stale");
        await page.evaluate(path=>fixture.moveFolder(path),recruitment);
        await activate(page.locator('.modal-container').last().getByRole("button",{name:"Create folder",exact:true}));
        await page.locator('.modal-container').last().locator('[role="alert"]').filter({hasText:"moved or removed"}).waitFor();
        await activate(page.locator('.modal-container').last().getByRole("button",{name:"Cancel",exact:true}));
        assert.ok(!await page.evaluate(path=>fixture.pathExists(path),recruitment+"/Stale"));
        assert.equal((await page.evaluate(()=>fixture.currentFolderContext())).keys,0,"No credential access permitted");
        assert.deepEqual(errors,[]);
        console.log(`PASS ${width}px: hosted ${mobile?"mobile source":"desktop search result"}, right sidebar search/source, exact folder with duplicate filenames, selected and sibling rows, missing result rejected, locked scope retained, no extra native tabs, ordinary vs Navigator behavior, nested New folder button, conflict/invalid/hidden name/cancel/stale parent and immediate tree refresh; zero API calls.`);
        await page.close();
        continue;
      }
      if (process.env.VCC_EXACT_PATH_ONLY) {
        const root="03 Areas/Operations/Teaching ";
        const current=root+"/Winter";
        await activate(tabs.getByRole("tab",{name:"Areas",exact:true}));
        await activate(page.getByRole("button",{name:/^Open folder Operations,/}));
        // Both names render as Teaching; pick the row with the trailing space.
        const teaching=page.getByRole("button",{name:/^Open folder Teaching\s*,/});
        const attrs=await teaching.evaluateAll(els=>els.map(el=>el.getAttribute("aria-label")));
        assert.equal(attrs.length,2,"distinct folders do not collapse into one");
        await activate(teaching.filter({hasText:"Teaching"}).and(page.locator('[aria-label^="Open folder Teaching ,"]')));
        await activate(page.getByRole("button",{name:/^Open folder Winter,/}));
        await activate(page.getByRole("button",{name:"Copy folder system path for Winter",exact:true}));
        await activate(page.getByRole("button",{name:"Copy vault-relative path for Winter",exact:true}));
        assert.deepEqual(await page.evaluate(()=>window.copiedPaths),["/Fixture Vault/"+current,current]);
        await activate(page.getByRole("button",{name:/^Preview Exact path/}));
        await page.waitForFunction(()=>document.querySelector(".fjg-vcc-preview-pane")?.getAttribute("aria-hidden")==="false");
        assert.ok((await page.locator(".fjg-vcc-preview-pane").textContent()).includes(current+"/Exact path.md"));
        assert.deepEqual(errors,[]);
        console.log(`Exact-path folder and preview verified at ${width}px (${mobile?"touch":"desktop"})`);
        await page.close();
        continue;
      }
      if (process.env.VCC_COPY_PATHS_ONLY) {
        await activate(tabs.getByRole("tab",{name:"Areas",exact:true}));
        await activate(page.getByRole("button",{name:/^Open folder Operations,/}));
        await activate(page.getByRole("button",{name:/^Open folder Operations Tasks,/}));
        const fullCopy=page.getByRole("button",{name:"Copy folder system path for Operations Tasks",exact:true});
        const relativeCopy=page.getByRole("button",{name:"Copy vault-relative path for Operations Tasks",exact:true});
        assert.equal(await fullCopy.evaluate(el=>el.nextElementSibling?.getAttribute("aria-label")),
          "Copy vault-relative path for Operations Tasks");
        for(const control of [fullCopy,relativeCopy]){
          const box=await control.boundingBox();
          assert.ok(box && box.x>=0 && box.x+box.width<=width,"copy buttons fit the visible header");
          if(mobile) assert.ok(box.width>=44 && box.height>=44,"mobile targets remain 44px");
          await activate(control);
        }
        assert.deepEqual(await page.evaluate(()=>window.copiedPaths),[
          "/Fixture Vault/03 Areas/Operations/Operations Tasks",
          "03 Areas/Operations/Operations Tasks",
        ]);
        assert.deepEqual(errors,[]);
        console.log(`Folder-path buttons verified at ${width}px (${mobile?"touch":"desktop"})`);
        await page.close();
        continue;
      }
      if (mobile && width <= 759) {
        const dock=page.locator(".fjg-vcc-mobile-dock");
        const dashboard=page.locator(".fjg-vcc");
        assert.equal(await dock.isVisible(),false,"portrait shows only the top navigation");
        assert.equal(await tabs.isVisible(),true);
        assert.equal(await page.getByRole("navigation",{name:"Mobile dashboard navigation"}).count(),0);
        assert.equal(await dashboard.evaluate(el=>getComputedStyle(el).paddingBottom),"0px","no unused portrait dock space");
        const programs=tabs.getByRole("tab",{name:"Programs",exact:true});
        await activate(programs);
        assert.equal(await programs.getAttribute("aria-selected"),"true");
        await page.setViewportSize({width:700,height:386});
        assert.equal(await dock.isVisible(),true,"compact landscape retains the dock");
        assert.equal(await dock.getByRole("button",{name:"Programs",exact:true}).getAttribute("aria-current"),"page");
        await page.setViewportSize({width,height:700});
        assert.equal(await dock.isVisible(),false,"returning to portrait hides the dock again");
        assert.equal(await programs.getAttribute("aria-selected"),"true","rotation preserves the route");
        await activate(tabs.getByRole("tab",{name:"Home",exact:true}));
      }
      assert.deepEqual((await tabs.getByRole("tab").allTextContents()).slice(0,5),["Home","Areas","Programs","Tasks","HTML"]);
      const capture=page.locator(".fjg-vcc-capture-grid");
      assert.deepEqual(await capture.locator(".fjg-vcc-capture-label").allTextContents(),["Thought","Email","Agenda item","All Files"]);
      assert.equal(await capture.getByRole("button",{name:"Capture Program update"}).count(),0);
      assert.equal(await tabs.getByRole("tab",{name:"All Files"}).count(),0);
      if (process.env.VCC_FIXTURE_OUTPUT_DIR) await page.screenshot({path:`${process.env.VCC_FIXTURE_OUTPUT_DIR}/all-files-home-${width}.png`});
      if (process.env.VCC_GLASS_ONLY) {
        const homeTab=tabs.getByRole("tab",{name:"Home",exact:true});
        const settingsTab=tabs.getByRole("tab",{name:"Settings",exact:true});
        const areasTab=tabs.getByRole("tab",{name:"Areas",exact:true});
        const homeRoute=page.locator('.fjg-vcc-route-view[data-route="home"]');
        const card=capture.getByRole("button",{name:"All Files",exact:true});
        const toggle=page.getByRole("checkbox",{name:"Glass Home cards",exact:true});
        const style=()=>card.evaluate(el=>{
          const cs=getComputedStyle(el);
          return {radius:cs.borderRadius,background:cs.backgroundImage,color:cs.color,height:el.getBoundingClientRect().height};
        });
        const classic=await style();
        assert.equal(await homeRoute.getAttribute("data-glass-cards"),null);
        await activate(settingsTab);
        assert.equal(await toggle.isChecked(),false);
        await activate(toggle);
        assert.equal(await toggle.isChecked(),true);
        await activate(homeTab);
        assert.equal(await homeRoute.getAttribute("data-glass-cards"),"");
        const glass=await style();
        assert.equal(glass.radius,"14px");
        assert.match(glass.background,/linear-gradient/);
        assert.equal(glass.height,classic.height,"glass does not increase card height");
        assert.equal(glass.color,classic.color,"text palette stays intact");
        if(mobile) assert.ok(glass.height>=44);
        await activate(card);
        assert.ok(await page.locator(".fjg-vcc-all-files").isVisible(),"styled card still opens All Files");
        assert.equal(await page.locator("[data-glass-cards]").count(),0,"other routes stay unstyled");
        await activate(page.getByRole("button",{name:"Back to Home",exact:true}));
        if (process.env.VCC_FIXTURE_OUTPUT_DIR && width===867) {
          await page.screenshot({path:`${process.env.VCC_FIXTURE_OUTPUT_DIR}/home-glass-dark.png`});
        }
        await activate(settingsTab);
        await activate(page.getByRole("button",{name:"Throwback light",exact:true}));
        await activate(homeTab);
        const light=await style();
        assert.equal(light.radius,"14px");
        assert.notEqual(light.background,glass.background);
        if (process.env.VCC_FIXTURE_OUTPUT_DIR && width===867) {
          await page.screenshot({path:`${process.env.VCC_FIXTURE_OUTPUT_DIR}/home-glass-light.png`});
        }
        await activate(areasTab);
        assert.equal(await page.locator("[data-glass-cards]").count(),0);
        await page.reload();
        await page.addStyleTag({content:readFileSync("styles.css","utf8")});
        await page.addScriptTag({content:bundle});
        await page.waitForFunction(()=>Boolean(window.fixture));
      await page.evaluate(()=>{
        window.copiedPaths=[];
        Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:async text=>window.copiedPaths.push(text)}});
      });
        assert.equal(await homeRoute.getAttribute("data-glass-cards"),"","style survives reload");
        await activate(settingsTab);
        assert.equal(await toggle.isChecked(),true);
        await activate(toggle);
        await activate(homeTab);
        assert.equal(await homeRoute.getAttribute("data-glass-cards"),null,"toggle off restores original look");
        assert.deepEqual(errors,[]);
        console.log(`Glass Home cards passed at ${width}px (${mobile ? "touch" : "desktop"})`);
        await page.close();
        continue;
      }
      const voice=page.getByRole("button",{name:"Talk to Vault",exact:true});
      const voiceBox=await voice.boundingBox();
      assert.ok(voiceBox && voiceBox.height>=44 && voiceBox.x>=0 && voiceBox.x+voiceBox.width<=width, "Voice entry stays reachable within the viewport");
      assert.equal(await voice.evaluate(button=>getComputedStyle(button).borderTopWidth),"1px");
      if (!process.env.VCC_PREVIEW_ONLY) {
      const duo="fjg-file-focus-duo:talk-to-vault";
      const objectives="fjg-task-manager:talk-to-dashboard";
      assert.deepEqual(await page.evaluate(()=>fixture.voiceResult()),{calls:[],notices:[]});
      await page.evaluate((ids)=>fixture.voiceProviders(ids),[duo,objectives]);
      await activate(voice);
      assert.deepEqual(await page.evaluate(()=>fixture.voiceResult()),{calls:[duo],notices:[]});
      await page.evaluate((ids)=>fixture.voiceProviders(ids),[objectives]);
      await activate(voice);
      assert.deepEqual(await page.evaluate(()=>fixture.voiceResult()),{calls:[duo,objectives],notices:[]});
      await page.evaluate(()=>fixture.voiceProviders([]));
      await activate(voice);
      const missingProvider=await page.evaluate(()=>fixture.voiceResult());
      assert.deepEqual(missingProvider.calls,[duo,objectives]);
      assert.match(missingProvider.notices[0],/enable FJG File Focus Duo or FJG Objective Manager/);
      await page.evaluate(([duo,objectives])=>fixture.voiceProviders([duo,objectives],duo),[duo,objectives]);
      await activate(voice);
      const providerFailure=await page.evaluate(()=>fixture.voiceResult());
      assert.deepEqual(providerFailure.calls,[duo]);
      assert.match(providerFailure.notices[0],/could not open/);
      assert.equal(await tabs.getByRole("tab",{name:"Home",exact:true}).getAttribute("aria-selected"),"true");
      await page.evaluate(duo=>fixture.voiceProviders([duo],'',{'fjg-file-focus-duo':'0.1.20'}),duo);
      await activate(voice);
      await page.waitForFunction(()=>fixture.voiceHandoff().launches.length===1);
      assert.deepEqual(await page.evaluate(()=>fixture.voiceHandoff()),{launches:[{id:duo,active:"home"}],reveals:[],active:"home"});
      await page.evaluate(async ({duo,objectives})=>{
        await fixture.visitPriorNoteThenHome();
        fixture.voiceProviders([duo,objectives],'',{'fjg-file-focus-duo':'0.1.20','fjg-task-manager':'0.30.18'});
      },{duo,objectives});
      await activate(voice);
      await page.waitForFunction(()=>fixture.voiceHandoff().launches.length===1);
      const wide = mobile && width >= 720;
      assert.deepEqual(await page.evaluate(()=>fixture.voiceHandoff()),{
        launches:[{id:duo,active:wide?"Root note.md":"home"}],
        reveals:wide?["Root note.md"]:[],
        active:wide?"Root note.md":"home",
      });
      await page.evaluate(()=>fixture.returnHome());
      if(wide){
        await page.evaluate(duo=>fixture.voiceProviders([duo],'',{'fjg-file-focus-duo':'0.1.19'}),duo);
        await activate(voice);
        await page.waitForFunction(()=>fixture.voiceResult().notices.length===1);
        assert.match((await page.evaluate(()=>fixture.voiceResult())).notices[0],/update FJG File Focus Duo to 0.1.20/);
        assert.deepEqual(await page.evaluate(()=>fixture.voiceHandoff()),{launches:[{id:duo,active:"home"}],reveals:[],active:"home"});
        await page.evaluate(async ({duo,objectives})=>{
          await fixture.visitPriorNoteThenHome();
          fixture.narrowVoiceRoot(670);
          fixture.voiceProviders([duo,objectives],'',{'fjg-file-focus-duo':'0.1.20','fjg-task-manager':'0.30.18'});
        },{duo,objectives});
        await activate(voice);
        await page.waitForFunction(()=>fixture.voiceHandoff().launches.length===1);
        assert.deepEqual(await page.evaluate(()=>fixture.voiceHandoff()),{launches:[{id:duo,active:"home"}],reveals:[],active:"home"});
        await page.evaluate(async ({duo,objectives})=>{
          fixture.narrowVoiceRoot(0);
          await fixture.visitPriorNoteThenHome();
          fixture.voiceProviders([duo,objectives],'',{'fjg-file-focus-duo':'0.1.19','fjg-task-manager':'v0.30.18'});
          fixture.delayVoiceReveal();
        },{duo,objectives});
        await activate(voice);
        await page.waitForFunction(()=>fixture.hasPendingReveal());
        await activate(voice);
        assert.deepEqual(await page.evaluate(()=>fixture.voiceHandoff()),{launches:[],reveals:["Root note.md"],active:"home"});
        await page.evaluate(()=>fixture.finishReveal());
        await page.waitForFunction(()=>fixture.voiceHandoff().launches.length===1);
        assert.deepEqual(await page.evaluate(()=>fixture.voiceHandoff()),{launches:[{id:objectives,active:"Root note.md"}],reveals:["Root note.md"],active:"Root note.md"});
        await page.evaluate(async duo=>{
          await fixture.visitPriorNoteThenHome();fixture.voiceProviders([duo],'',{'fjg-file-focus-duo':'0.1.20'});fixture.delayVoiceReveal();
        },duo);
        await activate(voice);
        await page.waitForFunction(()=>fixture.hasPendingReveal());
        await page.evaluate(()=>{fixture.visitOther();fixture.finishReveal();});
        await page.waitForFunction(()=>!fixture.hasPendingReveal());
        assert.deepEqual(await page.evaluate(()=>fixture.voiceHandoff()),{launches:[],reveals:["Root note.md"],active:"Different fixture.md"});
        if(duoSource){
          await page.evaluate(async duo=>{
            await fixture.visitPriorNoteThenHome();fixture.voiceProviders([duo],'',{'fjg-file-focus-duo':'0.1.20'});fixture.enableRealDuo();
          },duo);
          await activate(voice);
          const chat=page.locator(".fjgduo-vault-live-split-pane");
          await chat.waitFor();
          const lane=await chat.boundingBox(), note=await page.locator("#native-note").boundingBox();
          assert.ok(lane && note && lane.x+lane.width<=note.x+1, `Expected real provider chat left of native note: ${JSON.stringify({lane,note})}`);
          assert.equal(await page.locator("#native-note").textContent(),"Root note.md");
          assert.equal(await page.locator(".modal-container").count(),0);
          assert.deepEqual(await page.evaluate(()=>fixture.voiceHandoff()),{launches:[{id:duo,active:"Root note.md"}],reveals:["Root note.md"],active:"Root note.md"});
          await activate(chat.getByRole("button",{name:"Close conversation"}));
          assert.equal(await chat.count(),0);
        }
        await page.evaluate(()=>fixture.returnHome());
      }
      }
      const globalSearch=page.getByRole("searchbox",{name:"Search the current dashboard tab"});
      await globalSearch.fill("old home search");
      await activate(capture.getByRole("button",{name:"All Files",exact:true}));
      const allFiles=page.locator(".fjg-vcc-all-files");
      const allHeading=allFiles.locator(".fjg-vcc-folder-heading");
      const home=allFiles.getByRole("button",{name:"Back to Home",exact:true});
      assert.equal(await allHeading.textContent(),"Vault root");
      assert.equal(await globalSearch.inputValue(),"");
      assert.equal(await globalSearch.getAttribute("placeholder"),"Filter this folder");
      const rootFolders=await allFiles.locator(".fjg-vcc-folder-chip").allTextContents();
      assert.deepEqual(rootFolders.slice(0,4),["00 Inbox","01 Daily Notes","02 Programs","03 Areas"]);
      for (const normal of ["Artifacts","Wiki","tmp","Empty"]) assert.ok(rootFolders.includes(normal));
      for (const guarded of ["+","Users","copilot","Credentials"]) assert.ok(!rootFolders.includes(guarded));
      assert.equal(await allFiles.getByRole("button",{name:"Preview Root note, in Root note.md",exact:true}).count(),1);
      assert.equal(await allFiles.getByText("api_keys",{exact:true}).count(),0);
      if (process.env.VCC_FIXTURE_OUTPUT_DIR) await page.screenshot({path:`${process.env.VCC_FIXTURE_OUTPUT_DIR}/all-files-root-${width}.png`});
      await globalSearch.fill("EMPTY");
      assert.deepEqual(await allFiles.locator(".fjg-vcc-folder-chip").allTextContents(),["Empty"]);
      await activate(allFiles.getByRole("button",{name:"Open folder Empty",exact:true}));
      assert.equal(await allHeading.textContent(),"Empty");
      assert.ok(await allFiles.getByText("This folder is empty",{exact:true}).isVisible());
      await activate(allFiles.getByRole("button",{name:"Go up one folder"}));
      assert.equal(await allHeading.textContent(),"Vault root");
      await activate(allFiles.getByRole("button",{name:"Open folder Artifacts",exact:true}));
      const children=await allFiles.locator(".fjg-vcc-folder-chip").allTextContents();
      assert.ok(children.indexOf("Project 2")<children.indexOf("Project 11"));
      assert.ok(!children.includes(".private"));
      await activate(allFiles.getByRole("button",{name:"Open folder Project 2",exact:true}));
      assert.equal(await allHeading.textContent(),"Project 2");
      const report=allFiles.getByRole("button",{name:"Preview Report, in Artifacts/Project 2/Report.txt",exact:true});
      if (mobile) assert.ok((await report.boundingBox()).height>=44);
      await activate(report);
      await page.getByText("Fixture preview of Report",{exact:true}).waitFor();
      const details=page.getByRole("button",{name:"Report, file details",exact:true});
      const pathbar=page.locator(".fjg-vcc-preview-pathbar");
      const previewHeader=page.locator(".fjg-vcc-preview-header");
      if (mobile) {
        const close=page.getByRole("button",{name:"Close preview and return to the dashboard"});
        if (width > 759) {
          await activate(page.getByRole("button",{name:"Hide files while previewing this file"}));
          assert.equal(await page.getByRole("button",{name:"Show files while previewing this file"}).count(),1);
        }
        assert.ok((await previewHeader.boundingBox()).height <= 50,"mobile preview toolbar fits on one row");
        assert.ok((await close.boundingBox()).height >= 44,"Back keeps its touch target");
        assert.equal(await pathbar.isVisible(),false);
        await activate(details);
        assert.equal(await details.getAttribute("aria-expanded"),"true");
        assert.ok(await pathbar.getByText("Artifacts/Project 2/Report.txt",{exact:true}).isVisible());
        await activate(details);
        assert.equal(await details.getAttribute("aria-expanded"),"false");
        assert.equal(await pathbar.isVisible(),false);
      } else {
        assert.equal(await details.isVisible(),false);
        assert.ok(await pathbar.isVisible(),"desktop still shows the path");
      }
      await activate(page.getByRole("button",{name:"Close preview and return to the dashboard"}));
      await activate(allFiles.getByRole("button",{name:"Preview Attachment, in Artifacts/Project 2/Attachment.zip",exact:true}));
      await page.getByText("Native preview required",{exact:true}).waitFor();
      await page.getByRole("button",{name:"Open in tab",exact:true}).waitFor();
      await activate(page.getByRole("button",{name:"Close preview and return to the dashboard"}));
      if (process.env.VCC_PREVIEW_ONLY) {
        const longTitle="Schedule and Office Adjustments for the Student Support Services Weekly Workshop";
        await activate(allFiles.getByRole("button",{name:`Preview ${longTitle}, in Artifacts/Project 2/${longTitle}.md`,exact:true}));
        await page.getByText(`Fixture preview of ${longTitle}`,{exact:true}).waitFor();
        if (mobile) {
          const box=await previewHeader.boundingBox();
          assert.ok(box && box.height<=50,"a long Markdown title still leaves room for the file");
          const actions=previewHeader.locator("button:visible");
          for (const btn of await actions.all()) {
            const b=await btn.boundingBox();
            assert.ok(b && b.height>=44 && b.x>=box.x && b.x+b.width<=box.x+box.width+1);
          }
          await activate(page.getByRole("button",{name:"Hide header & tabs",exact:true}));
          assert.ok(await page.getByRole("button",{name:"Show header & tabs",exact:true}).isVisible());
          assert.ok(await page.getByText(`Fixture preview of ${longTitle}`,{exact:true}).isVisible());
        }
        await activate(page.getByRole("button",{name:"Close preview and return to the dashboard"}));
        assert.deepEqual(errors, []);
        console.log(`File preview passed at ${width}px (${mobile ? "touch" : "desktop"})`);
        await page.close();
        continue;
      }
      await activate(allFiles.getByRole("button",{name:"Vault root",exact:true}));
      assert.equal(await allHeading.textContent(),"Vault root");
      await page.evaluate(()=>window.fixture.setAllFilesFolder("Artifacts/Removed/Child"));
      assert.equal(await allHeading.textContent(),"Artifacts");
      await activate(home);
      assert.equal(await globalSearch.inputValue(),"old home search");
      await activate(capture.getByRole("button",{name:"All Files",exact:true}));
      assert.equal(await allHeading.textContent(),"Vault root");
      await activate(home);
      await globalSearch.fill("");
      const areaTab=tabs.getByRole("tab",{name:"Areas",exact:true});
      await activate(areaTab);
      const folderRail=page.locator(".fjg-vcc-folder-rail");
      const folderList=folderRail.locator(".fjg-vcc-panel-body");
      const showAreas=folderRail.getByRole("button",{name:"Show areas list",exact:true});
      const hideAreas=folderRail.getByRole("button",{name:"Hide areas list",exact:true});
      await showAreas.waitFor();
      assert.equal(await showAreas.getAttribute("aria-expanded"),"false");
      assert.equal(await folderList.isVisible(),false);
      if(mobile) assert.ok((await showAreas.boundingBox()).height>=44);
      await activate(page.getByRole("button",{name:/^Open folder Operations,/}));
      await showAreas.waitFor();
      await activate(showAreas);
      assert.equal(await folderList.isVisible(),true);
      await activate(page.getByRole("button",{name:/^Open folder Operations Tasks,/}));
      assert.equal(await hideAreas.getAttribute("aria-expanded"),"true");
      assert.equal(await folderList.isVisible(),true,"An explicitly opened list stays open when drilling down");
      await activate(hideAreas);
      await activate(page.getByRole("button",{name:/^Go (back|up) from Operations Tasks$/}));
      await showAreas.waitFor();
      assert.equal(await folderList.isVisible(),false,"An explicitly hidden list stays hidden after Back");
      await activate(tabs.getByRole("tab",{name:"Programs",exact:true}));
      await page.getByRole("button",{name:"Show programs list",exact:true}).waitFor();
      await activate(areaTab);
      await showAreas.waitFor();
      await activate(tasks);
      assert.equal(await tasks.getAttribute("aria-selected"),"true");
      if (width===320) assert.ok(await tabs.evaluate(el=>el.scrollWidth>el.clientWidth),"the folded route strip remains horizontally scrollable");
      assert.ok((await tasks.boundingBox()).height>=44 || !mobile);
      const row=page.locator("[data-route='task-folders'] .fjg-vcc-select-row");
      if (!(await row.count())) console.error(await page.locator("body").innerText(), errors, await page.evaluate(()=>window.notices));
      assert.equal(await row.first().locator(".fjg-vcc-row-title").textContent(),"Inbox / Files");
      assert.equal(await row.count(),7);
      assert.equal(await row.filter({hasText:"CalWORKs Tasks"}).count(),2);
      assert.equal(await row.filter({hasText:"Secret Tasks"}).count(),0);
      assert.equal(await page.locator(".fjg-vcc-folder-rail").evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
      if(mobile) assert.ok((await row.first().boundingBox()).height>=44);
      if (process.env.VCC_FIXTURE_OUTPUT_DIR) await page.screenshot({path:`${process.env.VCC_FIXTURE_OUTPUT_DIR}/tasks-folders-${width}.png`});
      const search=page.getByRole("searchbox",{name:"Search the current dashboard tab"});
      assert.equal(await row.getByText("08 Tasks",{exact:true}).count(),0);
      assert.equal(await row.getByText("New Tasks",{exact:true}).count(),0);
      assert.equal(await row.getByText("Older Tasks",{exact:true}).count(),0);
      assert.deepEqual(await row.locator(".fjg-vcc-task-folder-path").allTextContents(),["08 Tasks/Inbox/Files"]);
      assert.equal(await row.getByText("Subtasks",{exact:true}).count(),0);
      assert.equal(await row.getByText("Spring Workshop Tasks 2030",{exact:true}).count(),0);
      await search.fill("03 Areas/Operations/Operations Tasks/Spring Workshop");
      assert.equal(await row.count(),0,"nested objective paths are not listed as search hits");
      await search.fill("03 Areas/Operations/Operations Tasks");
      assert.equal(await row.count(),1,"underlying container path still matches search");
      assert.equal(await row.first().locator(".fjg-vcc-row-title").textContent(),"Operations Tasks");
      assert.equal(await row.first().locator(".fjg-vcc-task-folder-path").count(),0);
      if (mobile) {
        const frame=await row.first().boundingBox();
        assert.ok(frame && frame.height>=44 && frame.x+frame.width<=width+1);
      }
      await activate(row.first());
      assert.equal(await page.locator(".fjg-vcc-folder-heading").textContent(),"Operations Tasks");
      await activate(page.getByRole("button",{name:"Open folder Spring Workshop Tasks 2030, 2 files"}));
      await activate(page.getByRole("button",{name:"Open folder Files, 2 files"}));
      await activate(page.getByRole("button",{name:"Open folder Subtasks, 1 file"}));
      assert.equal(await page.locator(".fjg-vcc-folder-heading").textContent(),"Subtasks");
      assert.equal(await page.locator("[data-route='task-folders'] .fjg-vcc-row").filter({hasText:"Prepare slides"}).count(),1);
      assert.equal(await page.locator("[data-route='task-folders'] .fjg-vcc-row").filter({hasText:"Parent file"}).count(),0);
      await activate(page.getByRole("button",{name:mobile?"Go back from Subtasks":"Go up from Subtasks"}));
      assert.equal(await page.locator(".fjg-vcc-folder-heading").textContent(),"Files");
      await page.evaluate(()=>window.fixture.restoreOldTaskSelection());
      assert.equal(await page.locator(".fjg-vcc-folder-heading").textContent(),"Operations Tasks");
      assert.equal(await page.evaluate(()=>window.fixture.selectedTaskPath()),"03 Areas/Operations/Operations Tasks");
      await activate(page.getByRole("button",{name:"Back to Tasks Folders list"}));
      const liveTaskRow = row.getByText("Outreach · Tasks",{exact:true});
      assert.equal(await liveTaskRow.count(),1);
      assert.equal(await row.getByText("Outreach Tasks",{exact:true}).count(),1);
      assert.equal(await row.getByText("Retired · Tasks",{exact:true}).count(),0);
      await search.fill("staging");
      assert.equal(await row.count(),0);
      await search.fill("Example Vault");
      assert.equal(await row.count(),0);
      await search.fill("");
      await activate(liveTaskRow);
      assert.equal(await page.locator(".fjg-vcc-folder-heading").textContent(),"Outreach · Tasks");
      assert.equal(await page.locator("[data-route='task-folders'] .fjg-vcc-row").filter({hasText:"Active work"}).count(),1);
      assert.equal(await page.locator("[data-route='task-folders'] .fjg-vcc-row").filter({hasText:"Different work"}).count(),0);
      await activate(page.getByRole("button",{name:"Back to Tasks Folders list"}));
      await search.fill("recruitment");
      assert.equal(await row.count(),1);
      assert.equal(await row.first().locator(".fjg-vcc-row-title").textContent(),"CalWORKs Tasks");
      assert.equal(await row.first().locator(".fjg-vcc-task-folder-path").count(),0);
      await search.fill("mytasks");
      assert.equal(await row.count(),1);
      await search.fill("02 Programs/CalWORKs");
      assert.equal(await row.count(),1);
      await activate(row.first());
      assert.equal(await search.inputValue(),"");
      assert.equal(await page.locator(".fjg-vcc-folder-heading").textContent(),"CalWORKs Tasks");
      await activate(page.getByRole("button",{name:"Open folder 2026, 1 file"}));
      assert.equal(await page.locator(".fjg-vcc-folder-heading").textContent(),"2026");
      const plan=page.locator("[data-route='task-folders'] .fjg-vcc-row").filter({hasText:"Plan"});
      assert.equal(await plan.count(),1);
      const up=page.getByRole("button",{name:mobile?"Go back from 2026":"Go up from 2026"});
      await activate(up);
      await activate(page.getByRole("button",{name:"Back to Tasks Folders list"}));
      assert.equal(await row.first().locator(".fjg-vcc-row-title").textContent(),"Inbox / Files");
      await page.evaluate(()=>window.fixture.create("Elsewhere/New Tasks"));
      await row.getByText("New Tasks",{exact:true}).waitFor();
      await search.fill("02 Programs/CalWORKs/CalWORKs Tasks");
      assert.equal(await row.count(),1);
      await page.evaluate(()=>window.fixture.move("02 Programs/CalWORKs","02 Programs/CalWORKs Renamed"));
      await row.first().waitFor({state:"detached"});
      await search.fill("02 Programs/CalWORKs Renamed/CalWORKs Tasks");
      assert.equal(await row.count(),1);
      await search.fill("");
      await activate(row.filter({hasText:"New Tasks"}));
      assert.equal(await page.locator(".fjg-vcc-folder-heading").textContent(),"New Tasks");
      await page.evaluate(()=>window.fixture.move("Elsewhere/New Tasks","Elsewhere/No longer a match"));
      await row.getByText("New Tasks",{exact:true}).waitFor({state:"detached"});
      assert.equal(await page.evaluate(()=>window.fixture.selectedTaskPath()),"");
      await page.evaluate(()=>window.fixture.delete("08 Tasks/Inbox/Files"));
      await row.filter({hasText:"Inbox / Files"}).waitFor({state:"detached"});
      const review=tabs.getByRole("tab",{name:"File Review",exact:true});
      await activate(review);
      await page.locator(".fjg-vcc-file-review").waitFor();
      assert.deepEqual(errors,[]);
      console.log(`PASS Tasks Folders at ${width}px ${mobile?"mobile":"desktop"}: voice launch, folder list preference, tab, inbox first, search, nested navigation, live create/rename/move/delete and File Review`);
      await page.close();
    }
  } finally {await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
