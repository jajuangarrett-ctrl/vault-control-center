import { renderHomepage, validateHomepage, type SavedHomepage } from './saved-homepage';
import { bindNavigationTap } from './mobile-tab-tap';
import { HomepageNavigation, homepageAction, homepageBreadcrumbs, parentSection, type HomepageAction, type HomepageNavigationState } from './saved-homepage-navigation';

export interface HomepageSurfaceOptions {
  mobile:boolean;
  state?:unknown;
  onAction:(action:Exclude<HomepageAction,{kind:'section'}>,state:HomepageNavigationState,split?:boolean)=>Promise<void>;
  onReload:()=>Promise<void>;
  onState:(state:HomepageNavigationState)=>void;
  onMountObjectives?:(host:HTMLElement)=>void;
}
export interface HomepageSurface {
  element:HTMLElement;
  page:string;
  state:()=>HomepageNavigationState;
  restore:(state:HomepageNavigationState)=>void;
  select:(path:string)=>void;
  dispose:()=>void;
}

/** Only our deterministic, escaped renderer enters this style-isolated DOM.
 * No saved markup, page scripts, href navigation, eval or message bridge runs. */
export function mountHomepageSurface(parent:HTMLElement,manifest:SavedHomepage,options:HomepageSurfaceOptions):HomepageSurface {
  validateHomepage(manifest);
  const owner=parent.ownerDocument,view=owner.defaultView!;
  const element=owner.createElement('div');element.className='fjg-vcc-homepage-surface';element.dataset.ignoreSwipe='true';
  const toolbar=element.appendChild(owner.createElement('div'));toolbar.className='fjg-vcc-folder-toolbar fjg-vcc-homepage-navigation';toolbar.setAttribute('aria-label','Homepage folder navigation');
  const status=element.appendChild(owner.createElement('p'));status.className='fjg-vcc-homepage-status';status.setAttribute('role','status');status.hidden=true;
  const host=element.appendChild(owner.createElement('div'));host.className='fjg-vcc-homepage-document';
  const shadow=host.attachShadow({mode:'open'});
  const parsed=new view.DOMParser().parseFromString(renderHomepage(manifest,true,true),'text/html');
  if(parsed.body.querySelector('script,iframe,object,embed,link,form,base,img,video,audio') || Array.from(parsed.body.querySelectorAll('*')).some(e=>Array.from(e.attributes).some(a=>/^on|^(?:src|srcset)$/i.test(a.name))))throw Error('Unsupported homepage markup. Open the live overview.');
  const style=owner.createElement('style');
  style.textContent=(parsed.querySelector('style')?.textContent??'')
    .replace(/:root/g,':host').replace(/\bbody(?=[\s{])/g,'.homepage-document')
    .replace(/\ba(?=[:\s.,\[\]#>{])/g,'.hp-link')
    .replace(/@media\(max-width:760px\)/g,'@container vcc-homepage (max-width:760px)')
    .replace(/@media\(min-width:1500px\)/g,'@container vcc-homepage (min-width:1500px)')
    .replace(/100vh/g,'var(--hp-height,100vh)')+`
    :host{display:block;min-height:0;container-type:inline-size;container-name:vcc-homepage;height:100%;}
    .homepage-document{height:100%;overflow:auto;overscroll-behavior:contain;scroll-behavior:auto;}
    .hp-link{appearance:none;-webkit-appearance:none;text-align:left;font:inherit;color:inherit;border:0;background:none;cursor:pointer;max-width:100%;}
    .hp-link.button,.hp-link.card{border:1px solid var(--line);background:var(--paper)}
    .hp-link.primary{background:var(--accent);color:white;border-color:var(--accent)}
    .hp-link:hover{background:var(--calm)}.hp-link.primary:hover{background:#244b40}
    .hp-link[aria-current="true"]{background:var(--calm);box-shadow:inset 3px 0 var(--accent)}
    .nav .hp-link{width:100%}.rows .hp-link{width:100%}.skip:not(:focus){display:none}
    .homepage-document.hp-compact .topbar>:is(.actions,.crumb){display:none}
    .homepage-document.hp-compact .topbar{margin-bottom:8px;gap:6px;justify-content:flex-start}
    .topbar .hp-header-toggle{display:inline-flex;align-items:center;justify-content:center;min-height:44px;cursor:pointer;border:1px solid var(--line);border-radius:8px;background:var(--paper);color:var(--ink);font:600 13px system-ui;padding:5px 10px;white-space:nowrap}
    .topbar{flex-wrap:wrap}
    .nav-close,.nav-open{user-select:none;-webkit-user-select:none}
    @container vcc-homepage (max-width:760px){.nav{height:auto}.hero h1{font-size:30px}}
    .fjg-homepage-objectives{border:1px solid var(--line);border-radius:13px;background:var(--paper);padding:16px;margin:18px 0;color:var(--ink)}
    .fjg-homepage-objectives h2{margin:0 0 5px}.fjg-homepage-objectives p{font-size:13px;color:var(--muted);margin:7px 0}
    .fjg-homepage-objectives ul{list-style:none;padding:0;margin:7px 0}.fjg-homepage-objectives li{border-bottom:1px solid var(--line);padding:7px 0}
    .fjg-homepage-objectives details ul{padding-left:12px}.fjg-homepage-objectives li>div{font-size:12px;color:var(--muted);overflow-wrap:anywhere}
    .fjg-homepage-objectives button{min-height:44px;text-align:left;max-width:100%;white-space:normal;overflow-wrap:anywhere;border:1px solid var(--line);border-radius:7px;padding:8px 10px;background:var(--calm);color:var(--ink);font:inherit;font-weight:650;cursor:pointer}
    .fjg-homepage-objectives button:disabled{opacity:.55;cursor:not-allowed}.fjg-homepage-objectives summary{cursor:pointer;padding:8px 0;font-weight:600}

    `;
  shadow.append(style);
  const doc=owner.createElement('div');doc.className='homepage-document';
  for(const child of Array.from(parsed.body.childNodes))doc.append(owner.importNode(child,true));
  shadow.append(doc);
  for(const clock of Array.from(doc.querySelectorAll<HTMLTimeElement>('time.hp-run-time'))){
    const date=new Date(clock.dateTime);
    clock.title=clock.textContent??'';
    clock.textContent=date.toLocaleString(undefined,{year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
  }
  let navigation=new HomepageNavigation(manifest,options.state);
  let disposed=false,busy=false;
  const actions=new WeakMap<HTMLElement,HomepageAction>();
  const capture=(notify=false)=>{
    navigation.capture({top:doc.scrollTop,nav:(doc.querySelector('#nav-toggle') as HTMLInputElement).checked,
      expanded:Array.from(doc.querySelectorAll<HTMLDetailsElement>('details.tree[open]')).map(d=>d.dataset.treeId??'')});
    const state=navigation.state();if(notify)options.onState(state);return state;
  };
  const remember=()=>capture(true);
  const run=async(action:(state:HomepageNavigationState)=>Promise<void>)=>{
    if(busy||disposed)return;busy=true;const state=remember();status.hidden=false;status.textContent='Opening…';
    try{await action(state);if(!disposed){status.hidden=true;status.textContent='';}}
    catch(e){if(!disposed){status.hidden=false;status.textContent=e instanceof Error?e.message:'Could not open this item. Use Reload or Live overview.';}}
    finally{busy=false;}
  };
  // A section change can put a different button under the finger before
  // the browser synthesizes click. Cancel only the handled tap's touchend.
  let closeMenu=()=>{};
  function bind(button:HTMLButtonElement,action:(event:MouseEvent)=>void){
    bindNavigationTap(button,options.mobile,event=>{if(toolbar.contains(button))closeMenu();action(event);});
    if(!options.mobile)return;
    let handled=false;
    button.addEventListener('pointerup',e=>{handled=e.pointerType==='touch'&&e.defaultPrevented;});
    button.addEventListener('touchend',e=>{
      if(handled&&e.cancelable)e.preventDefault();
      handled=false;
    },{passive:false});
  }
  const activate=(action:HomepageAction,split=false)=>{
    if(action.kind==='section'){remember();if(navigation.go(action.section)){if(host.clientWidth<=760)navigation.current.nav=false;show();}}
    else void run(state=>options.onAction(action,state,action.kind==='file'&&split));
  };
  for(const anchor of Array.from(doc.querySelectorAll<HTMLAnchorElement>('a'))){
    const href=anchor.getAttribute('href')??'',action=homepageAction(manifest,href);
    const button=owner.createElement('button');button.type='button';button.className=anchor.className+' hp-link';button.dataset.ignoreSwipe='true';
    while(anchor.firstChild)button.append(anchor.firstChild);
    if(action){actions.set(button,action);button.dataset.homepageAction=action.kind;bind(button,event=>activate(action,action.kind==='file'&&event.shiftKey===true));if(action.kind==='file')button.title='Open in VCC · Shift-click to open in the right split';}
    else button.disabled=true;
    button.addEventListener('click',e=>e.stopPropagation());anchor.replaceWith(button);
  }
  for(const details of Array.from(doc.querySelectorAll<HTMLDetailsElement>('details.tree'))){
    const button=details.querySelector<HTMLElement>(':scope > .tree-body > .hp-link');
    const action=button&&actions.get(button);if(action?.kind==='section')details.dataset.treeId=action.section;
  }
  const button=(label:string,click:()=>void,cls='')=>{
    const b=owner.createElement('button');b.type='button';b.textContent=label;b.className=cls;b.setAttribute('aria-label',label);b.dataset.ignoreSwipe='true';
    bind(b,click);toolbar.append(b);return b;
  };
  const headerToggle=owner.createElement('button');
  headerToggle.type='button';headerToggle.className='hp-header-toggle';headerToggle.dataset.ignoreSwipe='true';
  doc.querySelector('.topbar')!.append(headerToggle);
  function setCompact(compact:boolean){
    doc.classList.toggle('hp-compact',compact);
    element.classList.toggle('hp-header-hidden',compact);
    headerToggle.textContent=compact?'Show header & tabs':'Hide header & tabs';
    headerToggle.setAttribute('aria-expanded',String(!compact));
  }
  setCompact(true);
  bind(headerToggle,()=>setCompact(!doc.classList.contains('hp-compact')));
  const back=button('Back',()=>{remember();if(navigation.back())show();});
  const up=button('Up',()=>{const section=parentSection(manifest,navigation.current.section);if(section)activate({kind:'section',section});});
  button('Home',()=>activate({kind:'section',section:'home'}));
  const crumbs=toolbar.appendChild(owner.createElement('nav'));crumbs.className='fjg-vcc-folder-breadcrumbs';crumbs.setAttribute('aria-label','Homepage folder path');
  button('Reload page',()=>void run(options.onReload),'fjg-vcc-homepage-reload');
  button('Analyze contents',()=>void run(state=>options.onAction({kind:'analyze'},state)),'fjg-vcc-homepage-analysis');
  button('Live overview',()=>void run(state=>options.onAction({kind:'overview'},state)));
  if(options.mobile){
    element.classList.add('hp-side-menu');
    const toggle=owner.createElement('button');
    toggle.type='button';toggle.className='hp-side-toggle';toggle.dataset.ignoreSwipe='true';
    element.prepend(toggle);
    const expand=(open:boolean)=>{
      toolbar.hidden=!open;
      toggle.setAttribute('aria-expanded',String(open));
      toggle.setAttribute('aria-label',open?'Close homepage menu':'Open homepage menu');
      toggle.textContent=open?'×':'☰';
    };
    expand(false);
    bind(toggle,()=>{toggle.focus({preventScroll:true});expand(toolbar.hidden);});
    closeMenu=()=>expand(false);
    element.addEventListener('pointerdown',event=>{
      if(!toolbar.contains(event.target as Node)&&event.target!==toggle)expand(false);
    },true);
    element.addEventListener('keydown',event=>{
      if(event.key==='Escape'&&!toolbar.hidden){event.stopPropagation();expand(false);toggle.focus();}
    });
  }
  function show(){
    if(disposed)return;
    for(const page of Array.from(doc.querySelectorAll<HTMLElement>('.pages > .page')))page.style.display=page.id===navigation.current.section?'block':'none';
    for(const detail of Array.from(doc.querySelectorAll<HTMLDetailsElement>('details.tree')))detail.open=navigation.current.expanded.includes(detail.dataset.treeId??'');
    (doc.querySelector('#nav-toggle') as HTMLInputElement).checked=navigation.current.nav;
    back.disabled=!navigation.past.length;up.disabled=parentSection(manifest,navigation.current.section)===null;
    crumbs.replaceChildren();
    doc.querySelector('.crumb')!.textContent=[manifest.title,...homepageBreadcrumbs(manifest,navigation.current.section).slice(1).map(c=>c.label)].join(' / ');
    doc.querySelectorAll<HTMLElement>('.nav [data-homepage-action=section]').forEach(b=>{const action=actions.get(b);b.classList.toggle('active',action?.kind==='section'&&action.section===navigation.current.section);});
    for(const [index,crumb] of homepageBreadcrumbs(manifest,navigation.current.section).entries()){
      if(index){const sep=owner.createElement('span');sep.className='fjg-vcc-folder-separator';sep.textContent='/';sep.setAttribute('aria-hidden','true');crumbs.append(sep);}
      const b=owner.createElement('button');b.type='button';b.className='fjg-vcc-folder-crumb';b.textContent=crumb.label;b.dataset.ignoreSwipe='true';
      if(crumb.section===navigation.current.section){b.setAttribute('aria-current','page');b.disabled=true;}
      else bind(b,()=>activate({kind:'section',section:crumb.section}));
      crumbs.append(b);
    }
    doc.scrollTop=navigation.current.top;
    options.onState(navigation.state());
  }
  const nav=doc.querySelector<HTMLInputElement>('#nav-toggle')!;
  nav.addEventListener('change',remember);
  doc.addEventListener('scroll',remember,{passive:true});
  doc.addEventListener('toggle',remember,true);
  // Prevent any future accidental anchor/form addition from navigating the host.
  doc.addEventListener('click',e=>{if((e.target as Element).closest?.('a'))e.preventDefault();},true);
  doc.addEventListener('submit',e=>e.preventDefault(),true);
  parent.append(element);
  if(options.onMountObjectives){
    const home=doc.querySelector<HTMLElement>('.home-page'),host=owner.createElement('div');
    host.dataset.ignoreSwipe='true';const anchor=home?.querySelector('.hp-analysis')??home?.querySelector('.start');
    if(anchor)anchor.insertAdjacentElement('afterend',host);else home?.append(host);
    if(host.isConnected){
      options.onMountObjectives(host);
      if(host.querySelector('[aria-label^="Open objective in Objective Manager"]')){
        const jump=owner.createElement('button');jump.className='hp-link button';jump.type='button';jump.textContent='Objectives & actions';jump.dataset.ignoreSwipe='true';
        bind(jump,()=>host.scrollIntoView({block:'start',behavior:'auto'}));
        home?.querySelector('.start .actions')?.append(jump);
      }
    }
  }
  const resize=new view.ResizeObserver(()=>{host.style.setProperty('--hp-height',host.clientHeight+'px');});resize.observe(host);
  host.style.setProperty('--hp-height',host.clientHeight+'px');show();
  const select=(path:string)=>{
    for(const link of Array.from(doc.querySelectorAll<HTMLElement>('[data-homepage-action="file"]'))){
      const action=actions.get(link);
      if(action?.kind==='file'&&action.path===path)link.setAttribute('aria-current','true');
      else link.removeAttribute('aria-current');
    }
  };
  return {element,page:manifest.page,state:()=>capture(),select,
    restore:state=>{navigation=new HomepageNavigation(manifest,state);show();},
    dispose:()=>{if(disposed)return;disposed=true;resize.disconnect();element.remove();}};
}
