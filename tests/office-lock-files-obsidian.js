// Isolated fixture only. Verify real Office documents are preserved and lock files merely hidden.
(async()=>{
 if(app.vault.getName()!=="obsidian-books-test")throw Error("Fixture only");
 const v=app.vault,w=app.workspace,p=app.plugins.getPlugin("vault-control-center"),q=app.plugins.getPlugin("fjg-vault-center-companion");
 const base="QA OfficeLock "+Date.now(),real=base+"/OfficeLockTarget.docx",lock=base+"/~$ficeLockTarget.DOCX",xlsx=base+"/~$Budget.xlsx",ordinary=base+"/~$Note.md", pdf=base+"/OfficeLockTarget.pdf", sub=base+"/~$Reference";
 const wait=(ms=100)=>new Promise(r=>setTimeout(r,ms)),check=(ok,m)=>{if(!ok)throw Error(m)},until=async(fn,m)=>{for(let i=0;i<75;i++){if(fn())return;await wait()}throw Error(m)};
 const fkey="fjg-vcc:folders-only-search:v1",historyKey="fjg-vcc:recent-searches:v1:names",oldScope=app.loadLocalStorage(fkey),oldHistory=app.loadLocalStorage(historyKey);
 app.saveLocalStorage(fkey,false);
 await p.openDashboard();const leaf=w.getLeavesOfType("fjg-vault-control-center")[0],view=leaf.view,old=view.getState(),root=()=>view.rootEl;
 const oldMobile=document.body.classList.contains("is-mobile");
 const panel=()=>w.getLeavesOfType("fjg-vcc-companion-actions")[0]?.view.contentEl;
 const row=(path)=>[...(panel()?.querySelectorAll("[data-path]")??[])].find(e=>e.dataset.path===path);
 try{
  await v.createFolder(base);
  const sample=v.getFileByPath("QA Word Preview/Word Preview.docx");check(sample,"Missing synthetic Word sample");
  await v.createBinary(real,await v.readBinary(sample));const bytes=new Uint8Array([1,2,3,4]).buffer;
  await v.createBinary(lock,bytes);await v.createBinary(xlsx,bytes);await v.create(ordinary,"Synthetic note");await v.createBinary(pdf,bytes);await v.createFolder(sub);
  await view.closePreview({restoreFocus:false});await view.refresh();view.renderContext().openAllFiles();view.renderContext().selectVaultFolder(base);
  await until(()=>root().querySelector(".fjg-vcc-live-folder-toggle"),"Folder overview not mounted");
  const top=[...root().querySelectorAll(".fjg-vcc-live-folder-toggle")].find(e=>e.textContent.trim()==="Files at the top level");
  check(top,"Top-level files section absent");if(top.getAttribute("aria-expanded")!=="true")top.click();
  await until(()=>root().textContent.includes("OfficeLockTarget"),"Actual file missing from overview");
  const folder=v.getFolderByPath(base),doc=v.getFileByPath(real),tmp=v.getFileByPath(lock);
  check(!root().textContent.includes("~$ficeLockTarget")&&!root().textContent.includes("~$Budget"),"Lock file visible in overview");
  const listing=q.listFolder(folder).map(e=>e.path);check(listing.includes(real)&&listing.includes(pdf)&&listing.includes(sub)&&listing.includes(ordinary)&&!listing.includes(lock)&&!listing.includes(xlsx),"Companion listing mismatch");
  check(p.companionBridge.list(leaf,folder).map(e=>e.path).includes(real)&&!p.companionBridge.list(leaf,folder).map(e=>e.path).includes(lock),"Bridge leaked lock file");
  check(!view.companionEntryIsLive(tmp)&&!view.canPreviewPath(lock),"Preview guard did not exclude lock");
  await q.openBrowserFile(doc); await q.openActions();
  await until(()=>view.activePreviewFile===doc&&view.previewPaneEl?.querySelector(".docx-wrapper section.docx"),"Real Word preview did not render");
  await until(()=>row(real),"Quick Actions didn't list actual Word file");
  check(!row(lock)&&!row(xlsx)&&row(pdf)&&row(sub),"Quick Actions exposed lock rows or hid valid siblings");
  check(view.previewPaneEl.textContent.includes("Synthetic Word Preview QA"),"Real Word text missing");
  document.body.classList.add("is-mobile");await wait(300);check(row(real)&&!row(lock),"Mobile styling exposed lock file");
  await q.openBrowserFile(tmp);check(view.activePreviewFile===doc,"Lock file replaced actual preview");
  document.body.classList.toggle("is-mobile",oldMobile);
  await view.closePreview({restoreFocus:false});await view.goHome();await wait(200);
  const input=root().querySelector(".fjg-vcc-global-field input");check(input,"Search field missing");input.value="LockTarget";input.dispatchEvent(new Event("input",{bubbles:true}));
  await until(()=>root().querySelector('.fjg-vcc-global-row[data-path="'+real+'"]'),"Search didn't return actual Word doc");
  check(!root().querySelector('.fjg-vcc-global-row[data-path="'+lock+'"]'),"Search returned lock file");
  check(v.getFileByPath(lock)===tmp && (await v.readBinary(tmp)).byteLength===4 && !!v.getFileByPath(xlsx),"Temporary file deleted or modified");
  return JSON.stringify({pass:true,overview:true,companion:true,search:true,mobile:true,docxPreview:true,lockUnchanged:true,otherFilesAndFolderPreserved:true});
 } finally {
  document.body.classList.toggle("is-mobile",oldMobile);
  root().querySelector('[aria-label="Close search results"]')?.click();
  await view.closePreview({restoreFocus:false});await view.setState(old,{});
  const f=v.getFolderByPath(base);if(f)await v.trash(f,true);await view.refresh();
  app.saveLocalStorage(fkey,oldScope);app.saveLocalStorage(historyKey,oldHistory);
 }
})().catch(e=>"FAIL "+e.stack)
