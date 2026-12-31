import {openHomepageAnalysis} from './saved-homepage-analysis-ui';
import {mountSavedHomepageObjectives} from './saved-homepage-objectives';
import { mountHomepageSurface, type HomepageSurface } from './saved-homepage-surface';
import { homepageAction, type HomepageNavigationState } from './saved-homepage-navigation';
import { ItemView, Modal, Notice, Platform, SuggestModal, TFile, type App, type Menu, type WorkspaceLeaf } from 'obsidian';
import type VaultControlCenterPlugin from './plugin';
import { createButton } from './dom';
import { DASHBOARD_VIEW_TYPE } from './types';
import { HomepageStore, eligibleHomePath, type LoadedHomepage } from './saved-homepage-store';
import { fileUri, safeHomePath, homeName, homeParent, homepageUri, type HomeEntry, type HomePin, type HomeSection, type SavedHomepage } from './saved-homepage';

export const SAVED_HOMEPAGE_VIEW = 'fjg-vcc-saved-homepage';
const message=(e:unknown)=>e instanceof Error?e.message:'The homepage could not be updated. The previous file was kept.';
class HomePicker extends SuggestModal<HomeEntry> {
  constructor(app:App,private entries:HomeEntry[],private pick:(e:HomeEntry)=>void) { super(app); this.setPlaceholder('Choose a folder or document'); }
  getSuggestions(query:string) { return this.entries.filter(e=>e.path.toLocaleLowerCase().includes(query.toLocaleLowerCase())); }
  renderSuggestion(e:HomeEntry,el:HTMLElement) { el.createEl('strong',{text:homeName(e.path)}); el.createEl('small',{text:e.path}); }
  onChooseSuggestion(e:HomeEntry) { this.pick(e); }
}
export class CustomizeHomepage extends Modal {
  draft:SavedHomepage;
  private busy=false;
  constructor(private controller:HomepageController,folder:string,private expected:LoadedHomepage|null,private done:()=>void) {
    super(controller.plugin.app); this.draft=structuredClone(expected?.manifest??controller.store.fresh(folder));
  }
  onOpen():void {
    this.titleEl.setText(this.expected?'Customize homepage':'Create homepage');
    this.modalEl.addClass('fjg-vcc-homepage-modal');
    const el=this.contentEl;
    el.createEl('p',{text:'Folder: '+this.draft.folder,cls:'fjg-vcc-hp-folder-location'});
    el.createEl('p',{text:'Choose the folders and documents to highlight. Their order and your wording stay in place when you refresh.'});
    const field=(label:string,value:string,change:(value:string)=>void,multiline=false)=>{
      const wrap=el.createEl('label',{cls:'fjg-vcc-hp-field'}); wrap.createSpan({text:label});
      const input=multiline?wrap.createEl('textarea'):wrap.createEl('input',{type:'text'});
      input.value=value; input.addEventListener('input',()=>change(input.value)); return input;
    };
    if(!this.expected) field('Save as',homeName(this.draft.page),v=>{this.draft.page=this.draft.folder+'/'+v;});
    field('Title',this.draft.title,v=>this.draft.title=v);
    field('Description',this.draft.intro,v=>this.draft.intro=v);
    field('Start here',this.draft.callout,v=>this.draft.callout=v,true);
    const setting=el.createEl('label',{cls:'fjg-vcc-hp-field'}); setting.createSpan({text:'When I click this folder in VCC'});
    const select=setting.createEl('select',{attr:{'aria-label':'Default view for this folder'}});
    select.createEl('option',{value:'live',text:'Live folder overview'}); select.createEl('option',{value:'saved',text:'Saved homepage'});
    select.value=this.draft.defaultView; select.onchange=()=>this.draft.defaultView=select.value==='saved'?'saved':'live';
    el.createEl('small',{text:'Applies only to this folder. Refresh is manual. Settings travel inside the saved HTML with your vault sync.'});
    const inventory=this.controller.store.inventory(this.draft.folder,this.draft.page);
    const pins=(key:'documents'|'folders',kind:'file'|'folder',heading:string)=>{
      el.createEl('h3',{text:heading});
      const list=el.createDiv({cls:'fjg-vcc-hp-pins'});
      const draw=()=>{
        list.empty();
        this.draft[key].forEach((pin,index)=>{
          const row=list.createDiv({cls:'fjg-vcc-hp-pin'});
          const label=row.createEl('input',{type:'text',attr:{'aria-label':'Display name for '+homeName(pin.path)}}); label.value=pin.label; label.oninput=()=>pin.label=label.value;
          const description=row.createEl('input',{type:'text',attr:{placeholder:'Optional description','aria-label':'Description for '+homeName(pin.path)}}); description.value=pin.description; description.oninput=()=>pin.description=description.value;
          const exists=inventory.some(e=>e.path===pin.path&&e.kind===kind);
          row.createEl('small',{text:(exists?'':'Unavailable · ')+pin.path});
          const actions=row.createDiv({cls:'fjg-vcc-hp-pin-actions'});
          const move=(delta:number)=>{const other=index+delta;[this.draft[key][index],this.draft[key][other]]=[this.draft[key][other],this.draft[key][index]];draw();};
          createButton(actions,{label:'Move up',icon:'arrow-up',disabled:index===0,onClick:()=>move(-1)});
          createButton(actions,{label:'Move down',icon:'arrow-down',disabled:index===this.draft[key].length-1,onClick:()=>move(1)});
          createButton(actions,{label:'Reassign',icon:'replace',onClick:()=>new HomePicker(this.app,inventory.filter(e=>e.kind===kind&&!this.draft[key].some(p=>p.path===e.path)),e=>{pin.path=e.path;draw();}).open()});
          createButton(actions,{label:'Unpin',icon:'x',onClick:()=>{this.draft[key].splice(index,1);draw();}});
        });
      };
      draw();
      createButton(el,{label:kind==='folder'?'Add highlighted folder':'Add featured document',icon:'plus',onClick:()=>new HomePicker(this.app,inventory.filter(e=>e.kind===kind&&!this.draft[key].some(p=>p.path===e.path)),e=>{if(this.draft[key].length>=60)return;this.draft[key].push({path:e.path,label:homeName(e.path).replace(/\.[^.]+$/,''),description:''});draw();}).open()});
    };
    pins('folders','folder','Highlighted folders'); pins('documents','file','Featured documents');
    el.createEl('h3',{text:'Homepage sections'});
    let order:HomeSection[]=[...this.draft.sections,...(['documents','folders','recent'] as HomeSection[]).filter(s=>!this.draft.sections.includes(s))];
    const sections=el.createDiv();
    const drawSections=()=>{
      sections.empty();
      order.forEach((section,index)=>{
        const row=sections.createDiv({cls:'fjg-vcc-hp-section'}), label=row.createEl('label'), toggle=label.createEl('input',{type:'checkbox'});
        toggle.checked=this.draft.sections.includes(section); label.createSpan({text:{documents:'Featured documents',folders:'Explore by folder',recent:'Recent changes'}[section]});
        toggle.onchange=()=>{this.draft.sections=order.filter(s=>s===section?toggle.checked:this.draft.sections.includes(s));};
        createButton(row,{label:'Move up',icon:'arrow-up',disabled:index===0,onClick:()=>{[order[index-1],order[index]]=[order[index],order[index-1]];this.draft.sections=order.filter(s=>this.draft.sections.includes(s));drawSections();}});
        createButton(row,{label:'Move down',icon:'arrow-down',disabled:index===order.length-1,onClick:()=>{[order[index+1],order[index]]=[order[index],order[index+1]];this.draft.sections=order.filter(s=>this.draft.sections.includes(s));drawSections();}});
      });
    }; drawSections();
    el.createEl('p',{text:'All files always includes the full visible folder tree, even when a homepage section is hidden. Missing pins are kept for you to reassign. A moved homepage or conflict copy pauses updates.'});
    const status=el.createEl('p',{attr:{role:'status','aria-live':'polite'}}), footer=el.createDiv({cls:'fjg-vcc-hp-dialog-actions'});
    createButton(footer,{label:'Cancel',onClick:()=>this.close()});
    const save=async(analyze=false)=>{
      if(this.busy)return; this.busy=true;
      el.querySelectorAll<HTMLInputElement>('button,input,textarea,select').forEach(e=>e.disabled=true);
      try { const result=await this.controller.store.save(this.draft,this.expected); this.controller.forceLive.delete(this.draft.folder); this.close(); await this.controller.changed(result.loaded); this.done(); new Notice(this.expected?'Homepage saved.':'Homepage created.');
        if(analyze)openHomepageAnalysis(this.controller,result.loaded); }
      catch(e) { status.setText(message(e)); }
      finally {this.busy=false;el.querySelectorAll<HTMLInputElement>('button,input,textarea,select').forEach(e=>e.disabled=false);}
    };
    createButton(footer,{label:this.expected?'Save changes':'Create homepage',className:'mod-cta',onClick:()=>void save()});
    if(!this.expected)createButton(footer,{label:'Create and analyze',icon:'sparkles',onClick:()=>void save(true)});
  }
}

export interface HomepagePreviewSource {
  origin?:WorkspaceLeaf;
  inline:boolean;
  back:()=>Promise<void>;
}

export class HomepageController {
  readonly store:HomepageStore;
  readonly forceLive=new Set<string>();
  private activeFolder='';
  private sessions=new Map<string,HomepageNavigationState>();
  private surfaces=new Set<HomepageSurface>();
  private origins=new WeakMap<WorkspaceLeaf,WorkspaceLeaf>();
  private rightSplits=new WeakMap<WorkspaceLeaf,{leaf:WorkspaceLeaf;path:string}>();
  private opening:Promise<void>|null=null;
  private openingPage='';
  constructor(readonly plugin:VaultControlCenterPlugin) { this.store=new HomepageStore(plugin.app); }
  async customize(folder:string,done:()=>void=()=>{}):Promise<void> {
    try { new CustomizeHomepage(this,folder,await this.store.find(folder),done).open(); } catch(e) {new Notice(message(e));}
  }
  async refresh(loaded:LoadedHomepage):Promise<void> {
    try {
      const result=await this.store.save(loaded.manifest,loaded,undefined,"refresh"); await this.changed(result.loaded);
      const {added,updated,removed}=result.changes;
      new Notice(!added&&!updated&&!removed?'No file changes; last refresh recorded.':`Homepage refreshed: ${added} added, ${updated} updated, ${removed} removed. Pins and wording kept.`);
    } catch(e) {new Notice(message(e));}
  }
  async changed(loaded:LoadedHomepage):Promise<void> {
    for(const leaf of this.plugin.app.workspace.getLeavesOfType(SAVED_HOMEPAGE_VIEW)) if(leaf.view instanceof SavedHomepageView && leaf.view.page===loaded.manifest.page) await leaf.view.draw();
    await this.plugin.refreshDashboardViews(false);
  }
  async open(page:string,origin?:WorkspaceLeaf):Promise<void> {
    if(this.opening&&this.openingPage===page)return this.opening;
    const previous=this.opening;
    const operation=(async()=>{
      await previous;
      try {
        await this.store.read(page);
        const workspace=this.plugin.app.workspace;
        const leaf=workspace.getLeavesOfType(SAVED_HOMEPAGE_VIEW)[0]??workspace.getLeaf('tab');
        if(origin)this.origins.set(leaf,origin);else this.origins.delete(leaf);
        await leaf.setViewState({type:SAVED_HOMEPAGE_VIEW,state:{page},active:true});
        await workspace.revealLeaf(leaf);
        if(Platform.isMobile){
          workspace.leftSplit?.collapse();
          workspace.rightSplit?.collapse();
        }
      } catch(e) {new Notice(message(e));}
    })();
    this.opening=operation;this.openingPage=page;
    try{await operation;}finally{if(this.opening===operation){this.opening=null;this.openingPage='';}}
  }
  async openDefault(folder:string,origin?:WorkspaceLeaf):Promise<boolean> {
    if(!eligibleHomePath(folder))return false;
    try {const loaded=await this.store.find(folder);if(loaded?.manifest.defaultView!=='saved')return false;await this.open(loaded.manifest.page,origin);return true;}
    catch(e){new Notice(message(e));return false;}
  }
  async overview(folder:string):Promise<void> {
    this.activeFolder=folder;this.forceLive.add(folder); await this.plugin.openDashboard();
    const leaf=this.plugin.app.workspace.getLeavesOfType(DASHBOARD_VIEW_TYPE)[0];
    const view=leaf?.view as ItemView & {companionReveal?:(folder:ReturnType<HomepageStore['folder']>)=>Promise<boolean>};
    if(view?.companionReveal) await view.companionReveal(this.store.folder(folder));
  }
  async protocol(params:Record<string,string>):Promise<void> {
    try {
      if(params.vault!==this.plugin.app.vault.getName() || Object.keys(params).some(k=>!['action','vault','page','id','do'].includes(k)) || !['open','overview','customize','refresh','analyze'].includes(params.do)) throw Error('Unsupported homepage link.');
      const loaded=await this.store.read(params.page);
      if(loaded.manifest.id!==params.id) throw Error('This homepage link is out of date. Open it from its folder in VCC.');
      this.store.invalidate(); const found=await this.store.find(loaded.manifest.folder);
      if(found?.raw!==loaded.raw) throw Error('Resolve the homepage conflict before continuing.');
      if(params.do==='open') await this.open(params.page);
      else if(params.do==='overview') await this.overview(loaded.manifest.folder);
      else if(params.do==='customize') await this.customize(loaded.manifest.folder);
      else if(params.do==='analyze') openHomepageAnalysis(this,loaded);
      else {
        const modal=new Modal(this.plugin.app); modal.titleEl.setText('Refresh this homepage?');
        modal.contentEl.createEl('p',{text:loaded.manifest.title+' · Refresh the file list and keep your pins and wording.'});
        createButton(modal.contentEl,{label:'Refresh homepage',onClick:()=>{modal.close();void this.refresh(loaded);}});
        createButton(modal.contentEl,{label:'Cancel',onClick:()=>modal.close()}); modal.open();
      }
    } catch(e) {new Notice(message(e));}
  }
  /** Only exact generated links are accepted. No executable messages or page JS. */
  async handleLink(href:string,loaded:LoadedHomepage,source:HomepagePreviewSource,splitOwner?:WorkspaceLeaf):Promise<void> {
    const m={...loaded.manifest,vault:this.plugin.app.vault.getName()};
    const action=homepageAction(m,href);
    if(action?.kind==='refresh') {await this.refresh(loaded);return;}
    if(action?.kind==='analyze') {openHomepageAnalysis(this,loaded);return;}
    if(action?.kind==='customize') {await this.customize(m.folder);return;}
    if(action?.kind==='overview') {await this.overview(m.folder);return;}
    if(action?.kind!=='file'||!eligibleHomePath(action.path))return;
    const file=this.plugin.app.vault.getAbstractFileByPath(action.path);
    if(!(file instanceof TFile)||file.path!==action.path) {new Notice('This file moved or was removed. Refresh the homepage.');return;}
    if(splitOwner){await this.openFileInRightSplit(splitOwner,file);return;}
    if(!await this.plugin.previewHomepageFile(file,source))new Notice('Could not preview this file in VCC. Refresh the homepage and try again.');
  }
  /** Explicit Shift-click only. Keep the homepage mounted; never replace an unrelated or pinned pane. */
  private async openFileInRightSplit(owner:WorkspaceLeaf,file:TFile):Promise<void> {
    const workspace=this.plugin.app.workspace,path=file.path;
    const attached=(leaf:WorkspaceLeaf)=>{let found=false;workspace.iterateAllLeaves(l=>{if(l===leaf)found=true;});return found||(typeof workspace.getLeavesOfType==='function'&&workspace.getLeavesOfType(leaf.getViewState().type).includes(leaf));};
    const live=()=>file.path===path&&this.plugin.app.vault.getAbstractFileByPath(path)===file;
    if(!attached(owner)||!live())throw Error('The homepage or file moved. Reopen it and try again.');
    let leaf:WorkspaceLeaf|undefined,created=false;
    const previous=this.rightSplits.get(owner);
    if(previous&&attached(previous.leaf)&&previous.leaf!==owner&&previous.leaf.getRoot()===owner.getRoot()){
      const state=previous.leaf.getViewState();
      const origin=owner.view.containerEl.getBoundingClientRect(),other=previous.leaf.view.containerEl.getBoundingClientRect();
      if(!state.pinned&&state.state?.file===previous.path&&other.width>0&&origin.width>0&&other.left>=origin.right-2)leaf=previous.leaf;
    }
    try{
      if(!leaf){leaf=workspace.createLeafBySplit(owner,'vertical',false);created=true;}
      if(!live()||!attached(owner)||!attached(leaf)||leaf===owner)throw Error('The file moved while the split was opening.');
      await leaf.openFile(file,{active:true});
      if(!live())throw Error('The file moved while the split was opening.');
      if(leaf.getViewState().state?.file!==path)throw Error('Obsidian could not open this file type in the right split.');
      this.rightSplits.set(owner,{leaf,path});
      await workspace.revealLeaf(leaf);
    }catch(e){
      if(created&&leaf&&attached(leaf)&&leaf.getViewState().type==='empty')leaf.detach();
      throw e instanceof Error?e:Error('Could not open the right split.');
    }
  }
  selectPreview(owner:WorkspaceLeaf,path:string):void {
    for(const surface of this.surfaces)if(owner.view.containerEl.contains(surface.element))surface.select(path);
  }
  /** Keep the point of return local to this click, even if another view of the
   * same page changes its own navigation or the dashboard refreshes. */
  private previewSource(owner:WorkspaceLeaf,page:string,state:HomepageNavigationState):HomepagePreviewSource {
    const workspace=this.plugin.app.workspace;
    const inline=!(owner.view instanceof SavedHomepageView);
    const origin=inline?owner:this.origins.get(owner);
    return {origin,inline,back:async()=>{
      let target=owner;
      if(!inline){
        if(workspace.getLeavesOfType(SAVED_HOMEPAGE_VIEW).includes(owner)&&
            owner.view instanceof SavedHomepageView&&owner.view.page===page){
          await workspace.revealLeaf(owner);
        }else{
          await this.open(page,origin);
          const reopened=workspace.getLeavesOfType(SAVED_HOMEPAGE_VIEW).find(l=>l.view instanceof SavedHomepageView&&l.view.page===page);
          if(!reopened)return;
          target=reopened;
        }
        workspace.setActiveLeaf(target,{focus:true});
      }
      this.sessions.set(page,state);
      for(const surface of this.surfaces){
        if(surface.page===page&&target.view.containerEl.contains(surface.element))surface.restore(state);
      }
    }};
  }
  surface(parent:HTMLElement,loaded:LoadedHomepage,owner:WorkspaceLeaf,state?:unknown,onState?:()=>void):HomepageSurface {
    for(const previous of this.surfaces)if(!previous.element.isConnected){previous.dispose();this.surfaces.delete(previous);}
    const local={...loaded.manifest,vault:this.plugin.app.vault.getName()};
    const surface=mountHomepageSurface(parent,local,{
      mobile:Platform.isMobile,state:state??this.sessions.get(local.page),
      onMountObjectives:host=>mountSavedHomepageObjectives(host,this.plugin.app,local.folder),
      onState:next=>{this.sessions.set(local.page,next);onState?.();},
      onReload:async()=>{const current=await this.store.read(local.page);await this.changed(current);},
      onAction:async (action,position,split)=>{
        const href=action.kind==='file'?fileUri(local.vault,action.path):homepageUri(local,action.kind);
        await this.handleLink(href,loaded,this.previewSource(owner,local.page,position),split&&action.kind==='file'?owner:undefined);
      },
    });
    this.surfaces.add(surface);return surface;
  }
  dispose():void {for(const surface of this.surfaces)surface.dispose();this.surfaces.clear();}
  async mount(parent:HTMLElement,folder:string,renderLive:()=>void,owner:WorkspaceLeaf,controlsOnly=false):Promise<void> {
    if(!folder || !eligibleHomePath(folder)) {renderLive();return;}
    if(!controlsOnly&&this.activeFolder!==folder) {this.forceLive.clear();this.activeFolder=folder;}
    try {
      const loaded=await this.store.find(folder); if(!parent.isConnected)return;
      const showSaved=!controlsOnly&&loaded?.manifest.defaultView==='saved'&&!this.forceLive.has(folder);
      if(!showSaved) renderLive();
      const bar=parent.createDiv({cls:'fjg-vcc-homepage-controls',attr:{'data-homepage-folder':folder}});
      if(!showSaved) {const actions=parent.querySelector('.fjg-vcc-home-actions');actions?.insertAdjacentElement('afterend',bar);}
      bar.createEl('strong',{text:'Saved homepage'+(controlsOnly?' · '+homeName(folder):'')});
      if(!loaded) createButton(bar,{label:'Create homepage',icon:'plus',onClick:()=>void this.customize(folder)});
      else {
        createButton(bar,{label:'Open homepage',icon:'external-link',onClick:()=>void this.open(loaded.manifest.page,owner)});
        createButton(bar,{label:'Refresh homepage',icon:'refresh-cw',onClick:()=>void this.refresh(loaded)});
        createButton(bar,{label:'Analyze contents',icon:'sparkles',onClick:()=>openHomepageAnalysis(this,loaded)});
        createButton(bar,{label:'Customize homepage',icon:'sliders-horizontal',onClick:()=>void this.customize(folder)});
        createButton(bar,{label:'Live overview',icon:'folder-open',onClick:()=>void this.overview(folder)});
        bar.createEl('small',{text:'Folder clicks: '+(loaded.manifest.defaultView==='saved'?'Saved homepage':'Live overview')});
        if(showSaved) this.surface(parent,loaded,owner);
      }
    } catch(e) {if(parent.isConnected){renderLive();parent.createEl('p',{cls:'fjg-vcc-homepage-error',text:message(e)});}}
  }
}

export class SavedHomepageView extends ItemView {
  page='';
  private generation=0;
  private currentSurface:HomepageSurface|null=null;
  private restoredNavigation:unknown;
  constructor(leaf:WorkspaceLeaf,private controller:HomepageController) {super(leaf);}
  getViewType():string {return SAVED_HOMEPAGE_VIEW;}
  getDisplayText():string {return this.page?homeName(this.page):'Saved homepage';}
  getIcon():string {return 'house';}
  onPaneMenu(menu:Menu,source:string):void {
    super.onPaneMenu(menu,source);
    if(!Platform.isMobile || !this.currentSurface)return;
    const controls=this.currentSurface.element.querySelectorAll<HTMLButtonElement>('.fjg-vcc-homepage-navigation > button');
    const icons=['arrow-left','arrow-up','house','refresh-cw','sparkles','folder-open'];
    controls.forEach((button,i)=>menu.addItem(item=>item.setSection('vcc-homepage')
      .setTitle(button.textContent??'').setIcon(icons[i]??'house').setDisabled(button.disabled)
      .onClick(()=>{if(button.isConnected)button.click();})));
  }
  getState():Record<string,unknown> {return {...super.getState(),page:this.page,navigation:this.currentSurface?.state()??this.restoredNavigation};}
  async setState(state:unknown,result:Parameters<ItemView['setState']>[1]):Promise<void> {
    const s=state&&typeof state==='object'?state as {page?:unknown;navigation?:unknown}:{};
    const next=typeof s.page==='string'&&safeHomePath(s.page)&&s.page.endsWith('.html')?s.page:this.page;
    if(next!==this.page){this.currentSurface?.dispose();this.currentSurface=null;this.restoredNavigation=undefined;}
    this.page=next;
    if(s.navigation!==undefined)this.restoredNavigation=s.navigation;
    await super.setState(state,result);
    await this.draw();
  }
  async onOpen():Promise<void> {this.contentEl.addClass('fjg-vcc-homepage-view');await this.draw();}
  async onClose():Promise<void> {this.generation++;this.currentSurface?.dispose();this.currentSurface=null;}
  private recovery(text:string):void {
    const holder=this.contentEl.createDiv({cls:'fjg-vcc-homepage-recovery'});
    this.contentEl.prepend(holder);
    holder.createEl('p',{text,attr:{role:'status'}});
    createButton(holder,{label:'Reload page',disabled:!this.page,onClick:()=>void this.draw()});
    createButton(holder,{label:'Open VCC',onClick:()=>void this.controller.plugin.openDashboard()});
  }
  async draw():Promise<void> {
    const generation=++this.generation;
    if(!this.page){if(!this.currentSurface){this.contentEl.empty();this.recovery('Choose Open homepage from a folder in VCC.');}return;}
    if(!this.currentSurface){this.contentEl.empty();this.recovery('Loading saved homepage…');}
    const state=this.restoredNavigation??this.currentSurface?.state();
    try {
      const loaded=await this.controller.store.read(this.page);if(generation!==this.generation)return;
      const surface=this.controller.surface(this.contentEl,loaded,this.leaf,state,()=>this.app.workspace.requestSaveLayout());
      this.currentSurface?.dispose();this.currentSurface=surface;this.restoredNavigation=undefined;
      this.contentEl.replaceChildren(surface.element);
    } catch(e) {
      if(generation!==this.generation)return;
      this.contentEl.querySelector('.fjg-vcc-homepage-recovery')?.remove();
      this.recovery(message(e)+' Use Reload page or Open VCC to continue.');
    }
  }
}
