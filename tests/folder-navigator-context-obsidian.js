// Exercise the real companion Folder Navigator and the VCC search entry points.
// Synthetic files only; never use the production vault.
(async()=>{
 if(app.vault.getName()!=="obsidian-books-test")throw Error("Fixture only");
 const w=app.workspace,vault=app.vault,host=app.plugins.getPlugin("vault-control-center"),quick=app.plugins.getPlugin("fjg-vault-center-companion");
 const wait=(ms=150)=>new Promise(r=>setTimeout(r,ms)),assert=(ok,msg)=>{if(!ok)throw Error(msg)};
 const until=async(f,n=45)=>{for(let i=0;i<n;i++){if(f())return true;await wait();}return false;};
 const folder="QA Navigator Context "+Date.now(), child=folder+"/Instructor Planning", other=folder+"/Unrelated";
 const target=child+"/Unique Instructor File.md", sibling=child+"/Sibling.md", unrelated=other+"/Other.md";
 await host.openDashboard();const leaf=w.getLeavesOfType("fjg-vault-control-center")[0],v=leaf.view,old=v.getState();
 const modal=()=>[...document.querySelectorAll(".fjg-note-toolbar-modal--navigator")].at(-1);
 const root=()=>v.contentRegionEl;
 const tabs=()=>{const arr=[];w.iterateRootLeaves(l=>arr.push(l));return arr;};
 const select=(path)=>[...(modal()?.querySelectorAll(".fjg-note-toolbar-modal__row")??[])].find(b=>b.querySelector(".fjg-note-toolbar-modal__row-path")?.textContent===path);
 const checkFolder=async(path,selected)=>{
   assert(await until(()=>v.activePreviewFile?.path===selected&&v.route==="all-files"&&v.allFilesFolderPath===path),"Right preview and left folder did not align: "+JSON.stringify({route:v.route,folder:v.allFilesFolderPath,preview:v.activePreviewFile?.path}));
   assert(root().querySelector(".fjg-vcc-folder-heading")?.textContent.includes(path.split("/").pop()),"Missing folder overview");
   assert(root().querySelector(".fjg-vcc-live-section .fjg-vcc-live-folder-toggle")?.getAttribute("aria-expanded")==="true","Top-level files not expanded");
   assert([...root().querySelectorAll("[data-file-path]")].some(el=>el.dataset.filePath===selected&&el.classList.contains("is-selected")),"Selected file not highlighted");
   assert(!root().querySelector(".fjg-vcc-work-grid"),"Home cards remained");
 };
 try{
  for(const f of [folder,child,other])await vault.createFolder(f);
  for(const [p,title] of [[target,"Instructor"],[sibling,"Sibling"],[unrelated,"Other"]])await vault.create(p,"# "+title+"\nSynthetic note.");
  await v.refresh();await host.companionBridge.home(leaf);await wait();
  assert(v.route==="home","Test must start at Home");
  const oldTabs=tabs();
  await quick.globalShortcut("navigator",leaf);assert(await until(()=>modal()),"Global Folder Navigator missing");
  const input=modal().querySelector("input.fjg-note-toolbar-modal__search");input.value=folder;input.dispatchEvent(new Event("input",{bubbles:true}));
  assert(await until(()=>select(child)),"Nested folder missing in Navigator search");
  select(child).click();
  assert(await until(()=>select(target)),"Exact nested file missing in Navigator");
  select(target).click();await checkFolder(child,target);
  assert(tabs().every(l=>oldTabs.includes(l)),"Unexpected standard tab opened");
  assert([...root().querySelectorAll("[data-file-path]")].some(el=>el.dataset.filePath===sibling),"Sibling file missing");
  // Launch the dashboard's Shift-click Folder Navigator from a different route.
  await v.closePreview({restoreFocus:false});v.navigate("home");await wait();
  host.browseFileFolder(leaf,target);assert(await until(()=>select(sibling)),"Shift-click folder Navigator did not list sibling: "+modal()?.textContent?.slice(0,1600));
  select(sibling).click();await checkFolder(child,sibling);
  // Existing Search All Folders name/path entry follows the same rule.
  await v.closePreview({restoreFocus:false});v.navigate("home");await wait();
  const search=v.rootEl.querySelector(".fjg-vcc-global-field input");search.value="Unique Instructor File";search.dispatchEvent(new Event("input",{bubbles:true}));
  assert(await until(()=>[...v.rootEl.querySelectorAll(".fjg-vcc-global-row")].some(r=>r.dataset.path===target)),"Name search missed fixture");
  [...v.rootEl.querySelectorAll(".fjg-vcc-global-row")].find(r=>r.dataset.path===target).click();await checkFolder(child,target);
  // Ordinary preview/answer citations intentionally do NOT redirect the browser.
  await v.closePreview({restoreFocus:false});v.navigate("home");await wait();
  await host.companionBridge.preview(leaf, vault.getFileByPath(unrelated));
  assert(v.route==="home"&&v.activePreviewFile?.path===unrelated,"Unrelated preview behavior changed");
  return "PASS "+(document.body.classList.contains("is-mobile")?"mobile":"desktop")+": global Navigator from Home, exact folder overview + expanded/selected file and sibling, Shift-click Navigator, Search All Folders, no extra tabs, ordinary previews unchanged.";
 }finally{
  for(const m of document.querySelectorAll(".fjg-note-toolbar-modal--navigator")) m.closest(".modal")?.querySelector(".modal-close-button")?.click();
  await v.closePreview({restoreFocus:false});await wait(500);
  const f=vault.getFolderByPath(folder);if(f)await vault.delete(f,true);
  await v.refresh();await v.setState(old,{});
 }
})().catch(e=>"FAIL "+e.stack)
