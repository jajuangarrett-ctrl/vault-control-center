import { ItemView, Modal, Notice, SuggestModal, TFile, type App, type WorkspaceLeaf } from 'obsidian';
import type VaultControlCenterPlugin from './plugin';
import { createButton } from './dom';
import { DASHBOARD_VIEW_TYPE } from './types';
import { HomepageStore, eligibleHomePath, type LoadedHomepage } from './saved-homepage-store';
import { homeName, homeParent, homepageUri, renderHomepage, type HomeEntry, type HomePin, type HomeSection, type SavedHomepage } from './saved-homepage';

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
    createButton(footer,{label:this.expected?'Save changes':'Create homepage',className:'mod-cta',onClick:async()=>{
      if(this.busy)return; this.busy=true;
      el.querySelectorAll<HTMLInputElement>('button,input,textarea,select').forEach(e=>e.disabled=true);
      try { const result=await this.controller.store.save(this.draft,this.expected); this.controller.forceLive.delete(this.draft.folder); this.close(); await this.controller.changed(result.loaded); this.done(); new Notice(this.expected?'Homepage saved.':'Homepage created.'); }
      catch(e) { status.setText(message(e)); }
      finally {this.busy=false;el.querySelectorAll<HTMLInputElement>('button,input,textarea,select').forEach(e=>e.disabled=false);}
    }});
  }
}

export class HomepageController {
  readonly store:HomepageStore;
  readonly forceLive=new Set<string>();
  private activeFolder='';
  private sessions=new Map<string,{section:string;top:number;nav:boolean}>();
  constructor(readonly plugin:VaultControlCenterPlugin) { this.store=new HomepageStore(plugin.app); }
  async customize(folder:string,done:()=>void=()=>{}):Promise<void> {
    try { new CustomizeHomepage(this,folder,await this.store.find(folder),done).open(); } catch(e) {new Notice(message(e));}
  }
  async refresh(loaded:LoadedHomepage):Promise<void> {
    try {
      const result=await this.store.save(loaded.manifest,loaded); await this.changed(result.loaded);
      const {added,updated,removed}=result.changes;
      new Notice(result.unchanged?'Homepage already up to date.':`Homepage refreshed: ${added} added, ${updated} updated, ${removed} removed. Pins and wording kept.`);
    } catch(e) {new Notice(message(e));}
  }
  async changed(loaded:LoadedHomepage):Promise<void> {
    for(const leaf of this.plugin.app.workspace.getLeavesOfType(SAVED_HOMEPAGE_VIEW)) if(leaf.view instanceof SavedHomepageView && leaf.view.page===loaded.manifest.page) await leaf.view.draw();
    await this.plugin.refreshDashboardViews(false);
  }
  async open(page:string):Promise<void> {
    try {
      await this.store.read(page);
      const workspace=this.plugin.app.workspace;
      const leaf=workspace.getLeavesOfType(SAVED_HOMEPAGE_VIEW)[0]??workspace.getLeaf('tab');
      await leaf.setViewState({type:SAVED_HOMEPAGE_VIEW,state:{page},active:true}); await workspace.revealLeaf(leaf);
    } catch(e) {new Notice(message(e));}
  }
  async openDefault(folder:string):Promise<boolean> {
    if(!eligibleHomePath(folder))return false;
    try {const loaded=await this.store.find(folder);if(loaded?.manifest.defaultView!=='saved')return false;await this.open(loaded.manifest.page);return true;}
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
      if(params.vault!==this.plugin.app.vault.getName() || Object.keys(params).some(k=>!['action','vault','page','id','do'].includes(k)) || !['open','overview','customize','refresh'].includes(params.do)) throw Error('Unsupported homepage link.');
      const loaded=await this.store.read(params.page);
      if(loaded.manifest.id!==params.id) throw Error('This homepage link is out of date. Open it from its folder in VCC.');
      this.store.invalidate(); const found=await this.store.find(loaded.manifest.folder);
      if(found?.raw!==loaded.raw) throw Error('Resolve the homepage conflict before continuing.');
      if(params.do==='open') await this.open(params.page);
      else if(params.do==='overview') await this.overview(loaded.manifest.folder);
      else if(params.do==='customize') await this.customize(loaded.manifest.folder);
      else {
        const modal=new Modal(this.plugin.app); modal.titleEl.setText('Refresh this homepage?');
        modal.contentEl.createEl('p',{text:loaded.manifest.title+' · Refresh the file list and keep your pins and wording.'});
        createButton(modal.contentEl,{label:'Refresh homepage',onClick:()=>{modal.close();void this.refresh(loaded);}});
        createButton(modal.contentEl,{label:'Cancel',onClick:()=>modal.close()}); modal.open();
      }
    } catch(e) {new Notice(message(e));}
  }
  /** Only exact generated links are accepted. No executable messages or page JS. */
  async handleLink(href:string,loaded:LoadedHomepage):Promise<void> {
    const m={...loaded.manifest,vault:this.plugin.app.vault.getName()};
    if(href===homepageUri(m,'refresh')) {await this.refresh(loaded);return;}
    if(href===homepageUri(m,'customize')) {await this.customize(m.folder);return;}
    if(href===homepageUri(m,'overview')) {await this.overview(m.folder);return;}
    let uri:URL; try{uri=new URL(href);}catch{return;}
    if(uri.protocol!=='obsidian:' || uri.hostname!=='open' || uri.username || uri.password || uri.hash || uri.pathname || [...uri.searchParams.keys()].some(k=>!['vault','file'].includes(k)) || uri.searchParams.getAll('file').length!==1 || uri.searchParams.getAll('vault').length!==1 || uri.searchParams.get('vault')!==m.vault) return;
    const path=uri.searchParams.get('file')??'';
    if(!eligibleHomePath(path) || !m.entries.some(e=>e.kind==='file'&&e.path===path))return;
    const file=this.plugin.app.vault.getAbstractFileByPath(path);
    if(!(file instanceof TFile) || file.path!==path) {new Notice('This file moved or was removed. Refresh the homepage.');return;}
    await this.plugin.app.workspace.getLeaf('tab').openFile(file);
  }
  frame(parent:HTMLElement,loaded:LoadedHomepage):HTMLIFrameElement {
    const iframe=parent.createEl('iframe',{cls:'fjg-vcc-homepage-frame',attr:{title:loaded.manifest.title,sandbox:'allow-same-origin',referrerpolicy:'no-referrer'}});
    iframe.addEventListener('load',()=>{
      const doc=iframe.contentDocument; if(!doc)return;
      const session=this.sessions.get(loaded.manifest.page)??{section:'home',top:0,nav:false};
      this.sessions.set(loaded.manifest.page,session);
      const select=(id:string)=>{
        const target=doc.getElementById(id);
        if(!target?.classList.contains('page'))return null;
        session.section=id;
        doc.querySelectorAll<HTMLElement>('.pages>.page').forEach(p=>p.style.display=p===target?'block':'none');
        return target;
      };
      select(session.section)??select('home');
      const nav=doc.getElementById('nav-toggle') as HTMLInputElement;
      nav.checked=session.nav;
      nav.addEventListener('change',()=>session.nav=nav.checked);
      iframe.contentWindow?.scrollTo(0,session.top);
      iframe.contentWindow?.addEventListener('scroll',()=>{session.top=iframe.contentWindow?.scrollY??0;},{passive:true});
      doc.addEventListener('click',event=>{
        const a=(event.target as Element)?.closest?.('a'); if(!a)return;
        const href=a.getAttribute('href')??'';
        event.preventDefault();
        if(href.startsWith('#')) {
          const id=href.slice(1), target=select(id);
          if(!target)return;
          // Script-free CSS works in exported files; use explicit panels in srcdoc,
          // whose fragment navigation would otherwise inherit the host base URL.
          if(iframe.clientWidth<=760) {nav.checked=false;session.nav=false;}
          session.top=0;iframe.contentWindow?.scrollTo(0,0); target.setAttribute('tabindex','-1'); target.focus({preventScroll:true});
        } else void this.handleLink(href,loaded);
      });
    });
    iframe.srcdoc=renderHomepage({...loaded.manifest,vault:this.plugin.app.vault.getName()});
    return iframe;
  }
  async mount(parent:HTMLElement,folder:string,renderLive:()=>void,controlsOnly=false):Promise<void> {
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
        createButton(bar,{label:'Open homepage',icon:'external-link',onClick:()=>void this.open(loaded.manifest.page)});
        createButton(bar,{label:'Refresh homepage',icon:'refresh-cw',onClick:()=>void this.refresh(loaded)});
        createButton(bar,{label:'Customize homepage',icon:'sliders-horizontal',onClick:()=>void this.customize(folder)});
        createButton(bar,{label:'Live overview',icon:'folder-open',onClick:()=>void this.overview(folder)});
        bar.createEl('small',{text:'Folder clicks: '+(loaded.manifest.defaultView==='saved'?'Saved homepage':'Live overview')});
        if(showSaved) this.frame(parent,loaded);
      }
    } catch(e) {if(parent.isConnected){renderLive();parent.createEl('p',{cls:'fjg-vcc-homepage-error',text:message(e)});}}
  }
}

export class SavedHomepageView extends ItemView {
  page='';
  private generation=0;
  constructor(leaf:WorkspaceLeaf,private controller:HomepageController) {super(leaf);}
  getViewType():string {return SAVED_HOMEPAGE_VIEW;}
  getDisplayText():string {return this.page?homeName(this.page):'Saved homepage';}
  getIcon():string {return 'house';}
  getState():Record<string,unknown> {return {page:this.page};}
  async setState(state:{page?:unknown},result:Parameters<ItemView['setState']>[1]):Promise<void> {this.page=typeof state.page==='string'?state.page:'';await this.draw();await super.setState(state,result);}
  async onOpen():Promise<void> {this.contentEl.addClass('fjg-vcc-homepage-view');if(this.page)await this.draw();}
  async draw():Promise<void> {
    const generation=++this.generation;
    try {const loaded=await this.controller.store.read(this.page);if(generation!==this.generation)return;this.contentEl.empty();this.controller.frame(this.contentEl,loaded);}
    catch(e){if(generation===this.generation){this.contentEl.empty();this.contentEl.createEl('p',{text:message(e)});}}
  }
}
