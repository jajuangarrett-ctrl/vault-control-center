(async()=>{
 if(app.vault.getName()!=="obsidian-books-test")throw Error("Fixture only");
 const p=app.plugins.getPlugin("vault-control-center"),w=app.workspace;
 const key="fjg-vcc:folders-only-search:v1",recent="fjg-vcc:recent-searches:v1:names",omniKey="fjg-vcc:recent-searches:v1:omni";
 const oldPref=app.loadLocalStorage(key),oldRecent=app.loadLocalStorage(recent),oldOmni=app.loadLocalStorage(omniKey);
 const wait=(ms=100)=>new Promise(r=>setTimeout(r,ms)),assert=(ok,m)=>{if(!ok)throw Error(m)},until=async(f,m)=>{for(let i=0;i<60;i++){if(f())return;await wait()}throw Error(m)};
 const token="FolderScopeQA"+Date.now(),folder=token,file=folder+"/Example "+token+".md",child=folder+"/Subfolder",nested=child+"/Sibling.md";
 await p.openDashboard();const leaf=w.getLeavesOfType("fjg-vault-control-center")[0],view=leaf.view,old=view.getState(),root=()=>view.rootEl;
 const oldStyle=root().getAttribute("style"),oldMobile=document.body.classList.contains("is-mobile");
 const input=(n=0)=>root().querySelectorAll(".fjg-vcc-global-field input")[n],toggle=()=>root().querySelector(".fjg-vcc-global-folders-toggle"),rows=()=>[...root().querySelectorAll(".fjg-vcc-global-row")],status=()=>root().querySelector(".fjg-vcc-global-result-head [role=status]").textContent;
 const set=(q,n=0)=>{const el=input(n);el.focus();el.value=q;el.dispatchEvent(new Event("input",{bubbles:true}));};
 try{
  app.saveLocalStorage(key,false);app.saveLocalStorage(recent,[]);app.saveLocalStorage(omniKey,["omni fixture"]);
  await app.vault.createFolder(folder);await app.vault.createFolder(child);await app.vault.create(file,"# Synthetic");await app.vault.create(nested,"# Nested");
  await view.refresh();view.navigate("home");await wait();
  if(toggle().getAttribute("aria-pressed")==="true")toggle().click();
  assert(toggle().getAttribute("aria-pressed")==="false","Default mixed search");
  set(token);await until(()=>rows().length===4&&status().includes("file/folder"),"Mixed file + folder results missing");
  toggle().click();await until(()=>rows().length===2&&status().includes("2 folder results"),"Folders-only did not rerun original query");
  assert(input().value===token&&toggle().getAttribute("aria-pressed")==="true","Query or state lost");
  assert(rows().every(r=>r.dataset.kind==="folder")&&rows().some(r=>r.dataset.path===child),"Nested matched folder missing");
  set("Example "+token);await until(()=>status()==="0 folder results","File-only query did not return zero folders");
  toggle().click();await until(()=>rows().length===1&&rows()[0].dataset.path===file,"Toggle off failed to restore mixed results");
  set(token);await until(()=>rows().length===4,"Mixed again");toggle().click();await until(()=>rows().length===2,"Folders again");
  // Opening a folder must preserve existing dashboard navigation and scope.
  rows().find(r=>r.dataset.path===folder).click();
  await until(()=>view.allFilesFolderPath===folder,"Folder did not open within VCC");
  await view.refresh();await wait();
  assert(toggle().getAttribute("aria-pressed")==="true"&&app.loadLocalStorage(key)===true,"Scope did not persist across remount");
  root().querySelectorAll(".fjg-vcc-global-history-button")[0].click();
  assert(root().querySelector(".fjg-vcc-global-history-query")?.textContent===token,"History missing");
  root().querySelector(".fjg-vcc-global-history-row").click();
  await until(()=>rows().length===2&&rows().every(r=>r.dataset.kind==="folder"),"History replay ignored current folder scope");
  root().querySelectorAll(".fjg-vcc-global-history-button")[1].click();
  assert(root().querySelector(".fjg-vcc-global-history-query")?.textContent==="omni fixture","Omni history changed");
  const sizes=[];
  for(const width of [1050,740,390,320]){
   document.body.classList.toggle("is-mobile",width<1050);root().style.width=width+"px";root().style.maxWidth=width+"px";await wait();
   const field=input().parentElement,b=toggle().getBoundingClientRect(),r=input().getBoundingClientRect(),h=field.querySelector(".fjg-vcc-global-history-button").getBoundingClientRect();
   assert(field.scrollWidth<=field.clientWidth+1,"Search row overflows "+width);
   assert(r.width>=45&&b.width>=28&&h.width>=28,"Search controls crowded "+width+" "+JSON.stringify([r.width,b.width,h.width]));
   assert(b.right<=r.left+1||r.right<=b.left+1,"Field overlaps toggle "+width);
   sizes.push({width,input:r.width,toggle:b.width});
  }
  return "PASS folders-only live filter, zero-file case, toggle restoration, internal folder navigation, remount, recent and Omni separation, responsive "+JSON.stringify(sizes);
 }finally{
  document.body.classList.toggle("is-mobile",oldMobile);if(oldStyle===null)root().removeAttribute("style");else root().setAttribute("style",oldStyle);
  root().querySelector('[aria-label="Close search results"]')?.click();
  input().value="";
  if(toggle()?.getAttribute("aria-pressed")!==String(oldPref===true))toggle()?.click();
  app.saveLocalStorage(key,oldPref);app.saveLocalStorage(recent,oldRecent);app.saveLocalStorage(omniKey,oldOmni);
  const f=app.vault.getFolderByPath(folder);if(f)await app.vault.trash(f,true);
  await view.refresh();await view.setState(old,{});
 }
})().catch(e=>"FAIL "+e.stack)
