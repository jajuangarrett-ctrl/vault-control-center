// Native isolated vault: exact-file delete via reader, sidebar and quick menu.
(async()=>{
 const vault=app.vault,w=app.workspace;
 if(vault.getName()!=="obsidian-books-test")throw Error("Fixture only");
 const p=app.plugins.getPlugin("vault-control-center"),q=app.plugins.getPlugin("fjg-vault-center-companion");
 await p.openDashboard();const leaf=w.getLeavesOfType("fjg-vault-control-center")[0],v=leaf.view,old=v.getState();
 const root=v.rootEl,oldWidth=root.style.width,wasMobile=document.body.classList.contains("is-mobile");
 const stamp=String(Date.now()),folder="Delete QA "+stamp;
 const path=name=>folder+"/"+name+" "+stamp+".md";
 const a=path("Reader"),b=path("Sidebar"),c=path("Menu"),d=path("Moved"),e=path("Replacement"),f=path("Native"),keep=path("Keep");
 const wait=ms=>new Promise(r=>setTimeout(r,ms)),check=(ok,msg)=>{if(!ok)throw Error(msg)},until=async(fn,msg)=>{for(let i=0;i<80;i++){const x=fn();if(x)return x;await wait(70)}throw Error(msg)};
 const button=(el,label)=>[...(el?.querySelectorAll("button")??[])].find(b=>b.textContent.trim()===label);
 const modal=()=>[...document.querySelectorAll(".modal")].find(m=>m.querySelector(".modal-title")?.textContent==="Delete file?");
 const open = async file=>{await w.revealLeaf(leaf);w.setActiveLeaf(leaf,{focus:true});await v.openPreview(file);await until(()=>v.activePreviewFile?.path===file&&v.previewPaneEl.querySelector(".fjg-vcc-preview-delete"),"Reader failed Open "+file);};
 const confirm=async(target,file)=>{check(target&&!target.disabled,"Missing Delete control");target.click();const m=await until(modal,"Confirmation absent");check(m.textContent.includes(file),"Wrong confirmation target");return m;};
 const deleted=async(file)=>{button(modal(),"Move to trash").click();await until(()=>!vault.getAbstractFileByPath(file)&&!modal(),"File not trashed");const list=await vault.adapter.list(".trash");const target=list.files.find(p=>p.endsWith("/"+file.split("/").at(-1)));check(target,"File not in recoverable local trash");check((await vault.adapter.read(target)).includes(stamp),"Wrong trash content");};
 const results=[];let native;
 try{
  await vault.createFolder(folder);
  for(const file of [a,b,c,d,f,keep])await vault.create(file,"# "+file+"\n"+stamp);
  await v.refresh();await open(a);
  const tools=v.previewPaneEl.querySelector(".fjg-vcc-preview-actions"),labels=[...tools.querySelectorAll("button")].map(x=>x.textContent.trim());
  check(labels.indexOf("Delete")===labels.indexOf("Move")+1&&labels.indexOf("Open in tab")===labels.indexOf("Delete")+1,"Wrong toolbar order "+labels);
  await confirm(tools.querySelector(".fjg-vcc-preview-delete"),a);button(modal(),"Cancel").click();
  check(vault.getFileByPath(a)&&v.activePreviewFile?.path===a,"Cancel changed file");
  // mobile on a constrained reader; preserve title and reachable buttons.
  document.body.classList.add("is-mobile");
  for(const width of [390,320]){
   root.style.width=width+"px";await wait(100);
   const del=v.previewPaneEl.querySelector(".fjg-vcc-preview-delete"),bar=v.previewPaneEl.querySelector(".fjg-vcc-preview-header");
   check(del.getBoundingClientRect().height>=44,"Small mobile delete target");
   check(bar.scrollWidth<=bar.clientWidth+2,"Mobile header clips controls at "+width);
  }
  root.style.width=oldWidth;document.body.classList.toggle("is-mobile",wasMobile);
  await confirm(v.previewPaneEl.querySelector(".fjg-vcc-preview-delete"),a);await deleted(a);await until(()=>v.activePreviewFile?.path!==a,"Deleted preview still open");
  check(vault.getFileByPath(keep),"Sibling affected");results.push("Reader order, cancellation, recoverable trash, mobile 390/320");
  await open(d);await confirm(v.previewPaneEl.querySelector(".fjg-vcc-preview-delete"),d);
  await vault.rename(vault.getFileByPath(d),e);await vault.create(d,"# Replacement "+stamp);
  button(modal(),"Move to trash").click();await until(()=>modal()?.querySelector('[role="alert"]')?.textContent.includes("changed or moved"),"Stale identity not rejected");
  check(vault.getFileByPath(e)&&vault.getFileByPath(d),"Wrong file trashed after rename");
  button(modal(),"Cancel").click();results.push("Renamed file and replacement protected");
  // Native sidebar current-note action.
  await open(b);await q.openActions(true);await wait(150);
  const side=()=>w.getLeavesOfType("fjg-vcc-companion-actions")[0]?.view.contentEl;
  const group=()=>side()?.querySelector(".fjg-vcca-target-actions");
  await until(()=>group()?.querySelector(".fjg-vcca-delete-file"),"Sidebar Delete file missing");
  if(!group().open)group().querySelector("summary").click();
  await confirm(group().querySelector(".fjg-vcca-delete-file"),b);await deleted(b);
  await until(()=>v.activePreviewFile?.path!==b,"Sidebar deletion left old preview");
  results.push("Sidebar current note uses same safe deletion and closes reader");
  await open(c);q.openQuickActions(leaf);const menu=await until(()=>document.querySelector(".fjg-vcca-quick-sheet"),"Quick Actions menu not opened");
  await confirm(button(menu,"Delete file"),c);await deleted(c);
  await until(()=>v.activePreviewFile?.path!==c,"Menu deletion left old preview");results.push("Quick Actions menu works");
  native=w.getLeaf("tab");await native.openFile(vault.getFileByPath(f));w.setActiveLeaf(native,{focus:true});
  await until(()=>q.sidebarSelection?.file?.path===f,"Native note context missing");
  await until(()=>group()?.querySelector(".fjg-vcca-delete-file"),"Native note delete missing");
  if(!group().open)group().querySelector("summary").click();
  await confirm(group().querySelector(".fjg-vcca-delete-file"),f);await deleted(f);
  check(vault.getFileByPath(keep),"Unrelated file affected");results.push("Native note uses same exact-file trash");
  native.detach();native=null;await w.revealLeaf(leaf);w.setActiveLeaf(leaf,{focus:true});
  await v.closePreview({restoreFocus:false});await v.companionReveal(vault.getFolderByPath(folder));
  await until(()=>q.sidebarSelection?.file==null,"Folder-only context stale");
  check(!group()?.querySelector(".fjg-vcca-delete-file"),"Folder-only deletion exposed");
  return JSON.stringify({pass:true,results});
 } finally{
  if(modal())button(modal(),"Cancel")?.click();
  native?.detach();root.style.width=oldWidth;document.body.classList.toggle("is-mobile",wasMobile);
  await v.closePreview({restoreFocus:false});const fixture=vault.getFolderByPath(folder);if(fixture)await vault.trash(fixture,true);
  await v.refresh();await v.setState(old,{});
 }
})().catch(e=>"FAIL "+e.stack)
