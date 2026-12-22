(async()=>{
 if(app.vault.getName()!=="obsidian-books-test")throw Error("Fixture only");
 const w=app.workspace,host=app.plugins.getPlugin("vault-control-center"),quick=app.plugins.getPlugin("fjg-vault-center-companion"),type="fjg-vault-control-center",sideType="fjg-vcc-companion-actions";
 const file=app.vault.getFileByPath("QA Mobile Quick Actions/Target /Reading.md");
 const ids=["home","search","new-note","folders","talk","objectives","recent","bookmarks","navigator","omni","agenda"];
 const mobile=document.body.classList.contains("is-mobile"),delay=(ms=100)=>new Promise(r=>setTimeout(r,ms)),assert=(ok,msg)=>{if(!ok)throw Error(msg);};
 const until=async(fn)=>{for(let i=0;i<30;i++){if(fn())return true;await delay();}return false;};
 const modal=()=>document.querySelector(".fjg-vcca-quick-sheet");
 const panel=()=>w.getLeavesOfType(sideType)[0]?.view.contentEl;
 const btn=(root,id)=>root?.querySelector('[data-global-action="'+id+'"]');
 const validate=(root)=>{assert(root,"Missing panel");for(const id of ids){const b=btn(root,id);assert(b&&!b.disabled&&b.getBoundingClientRect().height>=40,"Missing/disabled/small "+id);}};
 await host.openDashboard();
 let leaf=w.getLeavesOfType(type)[0],view=leaf.view,old=view.getState();
 let plain=null,stable;
 const use=async(id,fromOutside=false)=>{
  if(fromOutside){w.setActiveLeaf(plain,{focus:true});await delay();}
  if(mobile){quick.openQuickActions();await delay();validate(modal());btn(modal(),id).click();}
  else{assert(btn(panel(),id)===stable[id],"Persistent button replaced: "+id);btn(panel(),id).click();}
  await delay(350);
 };
 try{
  if(!mobile){await quick.openActions();await delay();validate(panel());stable=Object.fromEntries(ids.map(id=>[id,btn(panel(),id)]));assert(getComputedStyle(panel().querySelector(".fjg-vcca-home-bar")).position==="sticky","Not sticky");}
  plain=w.getLeaf("tab");await plain.openFile(file);
  for(const route of ["home","areas","programs","recent","bookmarks","settings"]){
   view.navigate(route);await delay();
   if(!mobile){for(const id of ids)assert(btn(panel(),id)===stable[id],"Button replaced on route "+route);}
  }
  await use("home",true);assert(view.route==="home","Home failed");
  await use("folders",true);assert(view.route==="all-files"&&!view.allFilesFolderPath,"Folders did not open at root");
  await use("recent",true);assert(view.route==="recent","Recent failed");
  await use("bookmarks",true);assert(view.route==="bookmarks","Bookmarks failed");
  await use("search",true);assert(view.rootEl.querySelector(".fjg-vcc-global-field input")===document.activeElement,"Search did not focus VCC field");
  await view.companionReveal(file.parent);
  await use("new-note",true);assert(await until(()=>document.querySelector(".fjg-vcc-new-note-form")),"No New Note form");
  assert(document.querySelector(".fjg-vcc-new-note-location").textContent.includes(file.parent.path),"Wrong note destination");
  [...document.querySelectorAll(".fjg-vcc-new-note-form button")].find(b=>b.textContent==="Cancel").click();
  const oldTalk=host.openTalkToVault;let selection;
  try {host.openTalkToVault=(origin,selected)=>{assert(origin===leaf,"Wrong talk origin");selection=selected;};await use("talk",true);assert(selection?.folder===file.parent.path,"Talk did not use VCC context");}finally{host.openTalkToVault=oldTalk;}
  await use("navigator",true);assert(await until(()=>document.querySelector(".fjg-note-toolbar-modal__navigator-heading")),"Navigator missing");
  const nav=document.querySelector(".fjg-note-toolbar-modal__navigator-heading");
  assert(nav.querySelector("p").title==="/"||nav.querySelector("p").title===vaultName()||nav.querySelector("p").textContent.includes("Vault"),"Navigator should open root: "+nav.textContent);
  nav.closest(".modal")?.querySelector(".modal-close-button")?.click();
  function vaultName(){return app.vault.getName()}
  await use("omni",true);assert(await until(()=>document.querySelector(".fjg-vcca-search-input")),"Omnisearch missing");
  document.querySelector(".fjg-vcca-search-input").closest(".modal")?.querySelector(".modal-close-button")?.click();
  // Verify existing provider commands without creating data or requiring permissions.
  const exec=app.commands.executeCommandById;let calls=[];
  try{app.commands.executeCommandById=function(id){calls.push(id);return true;};await use("objectives",true);await use("agenda",true);assert(calls.includes("fjg-task-manager:open-dashboard")&&calls.includes("agenda-capture:open-agenda-center"),"Wrong commands");}finally{app.commands.executeCommandById=exec;}
  assert(plain.view.file===file,"Unrelated editor changed");assert(w.getLeavesOfType(type).length===1,"Duplicate VCC");
  leaf.detach();await delay();
  if(mobile){quick.openQuickActions();await delay();validate(modal());btn(modal(),"recent").click();}else {validate(panel());btn(panel(),"recent").click();}
  assert(await until(()=>w.getLeavesOfType(type)[0]?.view.route==="recent"),"Failed when no VCC open");
  return "PASS all 11 persistent shortcuts, VCC/non-VCC and no-dashboard routes; mobile="+mobile;
 }finally{
  modal()?.querySelector(".fjg-vcca-sheet-close")?.click();plain?.detach();
  const live=w.getLeavesOfType(type)[0]?.view;if(live){await live.closePreview({restoreFocus:false});await live.setState(old,{});}
 }
})().catch(e=>"FAIL "+e.stack)
