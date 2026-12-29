// Real VCC/Quick Actions controls in the fixture. Clipboard writes are intercepted;
// no live vault content or system clipboard changes.
(async()=>{
 if(app.vault.getName()!=="obsidian-books-test")throw Error("Fixture only");
 const w=app.workspace,p=app.plugins.getPlugin("vault-control-center"),q=app.plugins.getPlugin("fjg-vault-center-companion"),vault=app.vault;
 const check=(v,m)=>{if(!v)throw Error(m)},wait=(ms=100)=>new Promise(r=>setTimeout(r,ms)),until=async(fn,msg)=>{for(let i=0;i<45;i++){if(fn())return;await wait()}throw Error(msg)};
 const clipboard=navigator.clipboard,prev=Object.getOwnPropertyDescriptor(clipboard,"writeText"),captured=[];
 const base="QA Overview Paths "+Date.now(),folder=base+"/Current folder",child=folder+"/Nested folder",file=child+"/Example with spaces.md",other=base+"/Other folder",unrelated=other+"/Example with spaces.md",secret=folder+"/Secrets",empty=folder+"/Empty folder";
 await p.openDashboard();const view=w.getLeavesOfType("fjg-vault-control-center")[0].view,old=view.getState(),root=()=>view.rootEl;
 const panel=()=>w.getLeavesOfType("fjg-vcc-companion-actions")[0]?.view.contentEl;
 const click=(el,label)=>{check(el,label+" absent");el.click()};
 let oldStyles=root().getAttribute("style"),oldMobile=document.body.classList.contains("is-mobile");
 try{
  Object.defineProperty(clipboard,"writeText",{configurable:true,value:async s=>{captured.push(s)}});
  await vault.createFolder(child);await vault.createFolder(empty);await vault.createFolder(other);await vault.createFolder(secret);
  await vault.create(folder+"/Current folder - Objective.md","# Objective bookkeeping");
  await vault.create(folder+"/Current folder - Updates.md","# Updates bookkeeping");
  await vault.create(file,"# Synthetic");await vault.create(unrelated,"# Unrelated");await vault.create(secret+"/Hidden.md","# Excluded");
  await view.closePreview({restoreFocus:false});await view.refresh();
  view.renderContext().openAllFiles();view.renderContext().selectVaultFolder(folder);
  await until(()=>root().querySelector(".fjg-vcc-copy-overview-folder"),"Folder overview toolbar missing");
  const folderButton=()=>root().querySelector(".fjg-vcc-overview-controls .fjg-vcc-copy-overview-folder");
  const fileButton=()=>root().querySelector(".fjg-vcc-overview-controls .fjg-vcc-copy-overview-file");
  check(folderButton()?.textContent.trim()==="Copy Folder System Path","Folder system label missing");check(fileButton()?.textContent.trim()==="Copy File System Path","File system label missing");
  click(folderButton(),"Copy Folder System Path");check(captured.at(-1)===vault.adapter.getFullPath(folder)&&captured.length===1,"Wrong absolute folder path");
  click(fileButton(),"Copy File System Path");const prompt=()=>[...document.querySelectorAll(".prompt")].find(e=>e.querySelector('input[placeholder="Choose a file to copy its full system path"]'));
  await until(prompt,"File chooser did not open");
  const option=()=>[...prompt().querySelectorAll(".suggestion-item")].find(x=>x.textContent.includes(file));
  await until(option,"Nested file not available");
  check(!prompt().textContent.includes(unrelated)&&!prompt().textContent.includes(secret),"File chooser included out-of-scope or sensitive entries");
  check(prompt().querySelectorAll(".suggestion-item").length===1&&!prompt().textContent.includes("Current folder - Objective.md")&&!prompt().textContent.includes("Current folder - Updates.md"),"Objective/Updates bookkeeping notes appeared in picker");
  click(option(),"Nested file option");await until(()=>captured.length===2,"File not copied");
  check(captured.at(-1)===vault.adapter.getFullPath(file)&&!view.activePreviewFile&&view.allFilesFolderPath===folder,"File path wrong or opened a file");
  // Expanded ordinary rows (even empty folders) copy their own path without requiring a note.
  for(const target of [child,empty]){
    const section=()=>[...root().querySelectorAll(".fjg-vcc-live-subfolder")].find(e=>e.dataset.folderPath===target);
    click(section()?.querySelector(".fjg-vcc-live-folder-toggle"),"Expand folder");
    await until(()=>section()?.querySelector(".fjg-vcc-live-folder-content .fjg-vcc-copy-overview-folder"),"Expanded folder path button absent");
    const buttons=section().querySelectorAll(".fjg-vcc-live-folder-tools .fjg-vcc-copy-overview-folder");
    check(buttons.length===1,"Folder path button duplicated");
    click(buttons[0],"Expanded folder path");
    check(captured.pop()===vault.adapter.getFullPath(target)&&!view.activePreviewFile&&view.allFilesFolderPath===folder,"Wrong expanded path or unexpected navigation");
    click(section()?.querySelector(".fjg-vcc-live-folder-toggle"),"Collapse folder");
  }
  // Focus mode should copy the focused subfolder instead of its parent.
  click([...root().querySelectorAll(".fjg-vcc-live-subfolder")].find(e=>e.dataset.folderPath===child)?.querySelector(".fjg-vcc-folder-focus-button"),"Focus folder");await until(()=>root().querySelector(".fjg-vcc-focused-folder-title"),"Focus did not open");
  click(root().querySelector(".fjg-vcc-live-folder-content .fjg-vcc-copy-overview-folder"),"Focused folder path");check(captured.at(-1)===vault.adapter.getFullPath(child)&&captured.length===3,"Focused path did not target child");
  // Native companion's folder and current-note paths remain distinct.
  await q.openBrowserFile(vault.getFileByPath(file));await q.openActions();await until(()=>q.sidebarSelection?.file?.path===file,"Companion did not follow file");
  const openSection=(name)=>{const e=[...panel().querySelectorAll("summary")].find(x=>x.textContent===name);check(e,name+" missing");if(!e.parentElement.open)e.click();return e.parentElement};
  const btn=(section,text)=>[...section.querySelectorAll("button")].find(b=>b.textContent.trim()===text);
  let folders=openSection("Folder actions"),notes=openSection("Current note actions");
  click(btn(folders,"Folder System Path"),"Full folder");await until(()=>captured.length===4,"Companion did not copy folder");
  check(captured.at(-1)===vault.adapter.getFullPath(child),"Companion copied wrong folder");
  click(btn(notes,"File System Path"),"Full file");await until(()=>captured.length===5,"Companion did not copy file");
  check(captured.at(-1)===vault.adapter.getFullPath(file),"Companion copied wrong file");
  click(btn(notes,"Parent Relative Path"),"Relative parent folder");await until(()=>captured.length===6,"Relative parent copy lost");check(captured.at(-1)===child,"Relative copy changed");
  click(btn(notes,"Copy Relative Path"),"Relative note path");await until(()=>captured.length===7,"Relative note copy lost");check(captured.at(-1)===file,"Relative note path changed");
  // Pinned/browsed folder stays independent of active note.
  await view.closePreview({restoreFocus:false});view.renderContext().selectVaultFolder(folder);await until(()=>root().querySelector(".fjg-vcc-copy-overview-folder"),"Return to overview");
  root().querySelector(".fjg-vcc-exit-folder-focus")?.click();await wait();
  document.body.classList.add("is-mobile");root().style.width="320px";root().style.maxWidth="320px";await wait();
  const toolbar=root().querySelector(".fjg-vcc-home-actions");check(toolbar.scrollWidth<=toolbar.clientWidth+1,"Header action row overflows mobile layout");
  check([...toolbar.querySelectorAll(".fjg-vcc-copy-overview-folder,.fjg-vcc-copy-overview-file")].every(x=>x.getBoundingClientRect().height>=44),"Mobile touch target unavailable: "+JSON.stringify([...toolbar.querySelectorAll(".fjg-vcc-copy-overview-folder,.fjg-vcc-copy-overview-file")].map(x=>x.getBoundingClientRect().height)));
  return JSON.stringify({pass:true,exactAbsoluteFolder:true,exactNestedFile:true,scopedChooser:true,noNavigation:true,focusPath:true,expandedEmptyAndNestedPaths:true,companionPaths:true,relativePreserved:true,mobileWidth:320});
 }finally{
  if(prev)Object.defineProperty(clipboard,"writeText",prev);else delete clipboard.writeText;
  document.body.classList.toggle("is-mobile",oldMobile);if(oldStyles===null)root().removeAttribute("style");else root().setAttribute("style",oldStyles);
  const prompt=[...document.querySelectorAll(".prompt")].find(e=>e.querySelector('input[placeholder="Choose a file to copy its full system path"]'));if(prompt)prompt.querySelector("input").dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}));
  await view.closePreview({restoreFocus:false});await view.setState(old,{});const f=vault.getFolderByPath(base);if(f)await vault.trash(f,true);await view.refresh();
 }
})().catch(e=>"FAIL "+e.stack)
