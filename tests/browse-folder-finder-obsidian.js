// Isolated fixture, real Electron shell.openPath for the two desktop buttons.
// No private vault data, no file open/modify/delete outside the fixture.
(async()=>{
 const vault=app.vault,w=app.workspace;
 if(vault.getName()!=="obsidian-books-test")throw Error("Fixture only");
 const p=app.plugins.getPlugin("vault-control-center"),q=app.plugins.getPlugin("fjg-vault-center-companion");
 if(!q.canRevealInFinder)throw Error("Desktop test requires Finder/file manager");
 await p.openDashboard();
 const leaf=w.getLeavesOfType("fjg-vault-control-center")[0],v=leaf.view,old=v.getState();
 const root="Finder QA "+Date.now(),a=root+"/Active",b=root+"/Pinned",file=a+"/Example.md";
 const wait=ms=>new Promise(r=>setTimeout(r,ms)),check=(ok,msg)=>{if(!ok)throw Error(msg)},until=async(fn,msg)=>{for(let i=0;i<90;i++){const x=fn();if(x)return x;await wait(70)}throw Error(msg)};
 const pane=()=>w.getLeavesOfType("fjg-vcc-companion-actions")[0]?.view.contentEl;
 const browser=()=>pane()?.querySelector(".fjg-vcca-browser");
 const buttons=(host,label)=>[...(host?.querySelectorAll("button")??[])].find(x=>x.textContent.trim()===label);
 const click=(host,label)=>{const x=buttons(host,label);check(x&&!x.disabled,"Missing "+label);x.click()};
 const displayed=()=>pane()?.querySelector(".fjg-vcca-title-row h3")?.title;
 const row=path=>[...(browser()?.querySelectorAll("[data-path]")??[])].find(x=>x.dataset.path===path);
 const group=name=>pane()?.querySelector(name);
 const shell=window.require("electron").shell,original=shell.openPath,originalShow=shell.showItemInFolder;
 const opens=[],reveals=[],results=[];let native;
 shell.openPath=async full=>{const value=await original.call(shell,full);opens.push({full,value});return value};
 shell.showItemInFolder=full=>{reveals.push(full)};
 const expectOpen=async(path,n)=>{await until(()=>opens.length===n,"Finder shell did not run");const entry=opens[n-1];check(entry.full===vault.adapter.getFullPath(path)&&entry.value==="","Wrong folder target or Finder rejected: "+JSON.stringify(entry));};
 try{
  await vault.createFolder(root);await vault.createFolder(a);await vault.createFolder(b);await vault.create(file,"# Synthetic note");
  await v.refresh();await v.openPreview(file);w.setActiveLeaf(leaf,{focus:true});await q.openActions(true);
  await until(()=>q.sidebarSelection?.file?.path===file&&browser(),"Active note sidebar missing");
  if(browser().classList.contains("is-collapsed"))click(pane(),"Show files");
  // Recover a possible previously pinned fixture context, then choose another
  // folder while retaining the original note.
  if(browser().querySelector(".fjg-vcca-browser-controls").hidden)click(pane(),"Folder controls");click(browser(),"Follow active note");await until(()=>displayed()===a,"Active folder not followed");
  click(browser(),"Pin folder");click(pane(),"Parent folder");await until(()=>row(b),"Pinned folder row missing");row(b).click();await until(()=>displayed()===b,"Pinned folder not displayed");
  const folders=()=>group(".fjg-vcca-folder-actions"),notes=()=>group(".fjg-vcca-target-actions");
  if(!folders().open)folders().querySelector("summary").click();
  if(!notes().open)notes().querySelector("summary").click();
  click(folders(),"Browse This Folder");await expectOpen(b,1);
  check(displayed()===b&&v.activePreviewFile?.path===file,"Browse This Folder changed pinned folder or reader");
  click(notes(),"Browse folder");await expectOpen(a,2);
  check(displayed()===b&&v.activePreviewFile?.path===file,"Browse folder changed pinned folder or reader");
  click(notes(),q.finderLabel);await until(()=>reveals.length===1,"Reveal in Finder not dispatched");check(reveals[0]===vault.adapter.getFullPath(file),"Reveal in Finder no longer selects the file");
  results.push("Actual OS openPath succeeded for pinned folder and current note parent; Reveal still targets file");
  native=w.getLeaf("tab");await native.openFile(vault.getFileByPath(file));w.setActiveLeaf(native,{focus:true});await until(()=>q.sidebarSelection?.file?.path===file&&q.readingLeaf===native,"Native context missing");
  // Verify the original desktop routing also works when reading a native note;
  // use a captured target here to avoid another Finder window.
  const originalReveal=q.revealInFinder;let captured;
  q.revealInFinder=async item=>{captured=item};
  try{click(notes(),"Browse folder");await until(()=>captured,"Native browse not dispatched");check(captured===vault.getFolderByPath(a),"Native note wrong folder");}
  finally{q.revealInFinder=originalReveal}
  results.push("Native note dispatches its exact parent folder");
  // Switch to the non-desktop branch and ensure sidebar browse still follows
  // the active note instead of making an OS request.
  Object.defineProperty(q,"canRevealInFinder",{configurable:true,value:false});
  const actionPanel=[...q.panels][0];actionPanel.render(true);
  click(notes(),"Browse folder");await until(()=>displayed()===a,"Mobile browse no longer follows active note");
  check(opens.length===2,"Mobile attempted OS file manager");
  results.push("Non-desktop branch keeps in-app browsing");
  return JSON.stringify({pass:true,results,opens:opens.map(x=>x.value==="")});
 }finally{
  delete q.canRevealInFinder;shell.openPath=original;shell.showItemInFolder=originalShow;
  native?.detach();await v.closePreview({restoreFocus:false});const folder=vault.getFolderByPath(root);if(folder)await vault.trash(folder,true);
  await v.refresh();await v.setState(old,{});q.refresh();
 }
})().catch(e=>"FAIL "+e.stack)
