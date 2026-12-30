(async()=>{
 if(app.vault.getName()!=="obsidian-books-test")throw Error("Fixture only");
 const p=app.plugins.getPlugin("vault-control-center"),q=app.plugins.getPlugin("fjg-vault-center-companion"),w=app.workspace;
 const wait=(ms=80)=>new Promise(r=>setTimeout(r,ms)),check=(ok,msg)=>{if(!ok)throw Error(msg)},until=async(fn,msg)=>{for(let i=0;i<50;i++){if(fn())return;await wait(80)}throw Error(msg)};
 await p.openDashboard();const leaf=w.getLeavesOfType("fjg-vault-control-center")[0],view=leaf.view,old=view.getState();
 const root="02 Programs/Compact Sidebar QA "+Date.now(),a=root+"/Active project folder",b=root+"/Pinned folder",file=a+"/A long file name that must remain fully readable in a narrow sidebar.md";
 const all=["Folder actions","Current note actions"],getPanel=()=>w.getLeavesOfType("fjg-vcc-companion-actions")[0]?.view.contentEl;
 const btn=(root,label)=>[...root.querySelectorAll("button")].find(e=>(e.textContent.trim()===label||e.getAttribute("aria-label")===label)),click=(root,l)=>{const e=btn(root,l);check(e&&!e.disabled,"Missing "+l);e.click()};
 const selector="[data-path]",browser=()=>getPanel().querySelector(".fjg-vcca-browser"),rows=()=>browser().querySelector(".fjg-vcca-rows");
 const summary=n=>[...getPanel().querySelectorAll("summary")].find(e=>e.textContent===n);
 const target=()=>getPanel().querySelector("[data-global-action=new-note]");
 let host,styles,prevMobile=document.body.classList.contains("is-mobile"),mobileLayout=prevMobile||globalThis.__vccaMobileLayout===true,captured=[],bridge=p.companionBridge,oldShortcut=bridge.shortcut,oldFolder=bridge.folderAction;
 const dimensions=[];
 try{
  for(const f of [root,a,b])await app.vault.createFolder(f);
  await app.vault.create(file,"# Synthetic QA");for(let i=0;i<52;i++)await app.vault.create(a+"/File "+String(i).padStart(2,"0")+".md","# Example");
  await app.vault.create(b+"/Other file.md","# Example");
  await q.openBrowserFile(app.vault.getFileByPath(file));await q.openActions();await until(()=>rows()?.querySelector('[aria-current=true]'),"No active file in sidebar");
  host=getPanel();styles=host.getAttribute("style");
  if(mobileLayout&&!prevMobile)host.classList.add("is-mobile");
  check(host.querySelectorAll("[data-global-action]").length===11,"Lost shortcuts");
  for (const el of [browser(),rows(),host.querySelector(".fjg-vcca-actions-footer"),host.querySelector(".fjg-vcca-folder-actions")]){
    check(!el.hasAttribute("aria-label")&&!el.hasAttribute("title"),"Redundant container tooltip remains");
  }
  check(document.getElementById(browser().getAttribute("aria-labelledby"))?.textContent==="Active project folder","Accessible browser label lost");
  check(document.getElementById(rows().getAttribute("aria-labelledby"))?.textContent==="Active project folder","Accessible file list label lost");
  check(all.every(n=>!summary(n).parentElement.open),"Action groups not collapsed by default");
  check(host.querySelector(".fjg-vcca-global-shortcuts").hidden&&btn(host,"Show shortcuts")?.getAttribute("aria-expanded")==="false"&&rows(),"File browser is not the only expanded section by default");
  check(target().textContent.includes("active")&&target().title.includes(a),"Global note target unclear");
  for(const [width,height,mobile] of (mobileLayout?[[320,710,true],[320,420,true]]:[[360,850,false],[300,680,false],[320,420,false]])){
   Object.assign(host.style,{width:width+"px",height:height+"px",minHeight:"0",maxHeight:height+"px",minWidth:"0",maxWidth:width+"px"});
   await wait(180);
   let r=rows();const frame=host.querySelector(".fjg-vcca-follow-panel"),header=host.querySelector(".fjg-vcca-home-bar"),footer=host.querySelector(".fjg-vcca-actions-footer");
   const metrics={width,height,mobile,frameHeight:Math.round(frame.getBoundingClientRect().height),headerHeight:Math.round(header.getBoundingClientRect().height),fileHeight:Math.round(r.getBoundingClientRect().height),fileOverflow:r.scrollHeight>r.clientHeight,footerHeight:Math.round(footer.getBoundingClientRect().height),overflowX:frame.scrollWidth>frame.clientWidth+2};
   if(mobile){
    const heading=getPanel().querySelector(".fjg-vcca-title-row"),controls=browser().querySelector(".fjg-vcca-browser-controls");
    metrics.folderToolbarHeight=Math.round(heading.getBoundingClientRect().height);
    check(metrics.folderToolbarHeight<=48&&controls.getBoundingClientRect().height===0,"Mobile folder toolbar is not compact");
    for(const label of ["Parent folder","Folder controls","Hide files"]){
     const control=btn(heading,label),rect=control.getBoundingClientRect();
     check(rect.width>=24&&rect.height>=44&&control.getAttribute("aria-label"),"Missing accessible touch target "+label);
    }
    if(height>=710)check(metrics.fileHeight>=Math.min(260,Math.round(metrics.frameHeight*.35)),"Mobile list did not reclaim navigation space "+JSON.stringify(metrics));
    click(heading,"Folder controls");check(browser().querySelector(".fjg-vcca-browser-controls").getBoundingClientRect().height>0&&browser().querySelector(".fjg-vcca-browser-controls").textContent.includes(a),"Full path and navigation menu did not open");
    check(btn(browser().querySelector(".fjg-vcca-browser-controls"),"Follow active note").getBoundingClientRect().height>=44&&btn(browser().querySelector(".fjg-vcca-browser-controls"),"Pin folder").getBoundingClientRect().height>=44,"Menu controls inaccessible");
    click(heading,"Folder controls");check(browser().querySelector(".fjg-vcca-browser-controls").getBoundingClientRect().height===0,"Navigation menu did not collapse");
   }
   r=rows();dimensions.push(metrics);
   check(host.querySelector(".fjg-vcca-global-shortcuts").hidden,"Shortcuts auto-expanded on resize");
   check(r.clientHeight>=65,"No independently usable file area "+JSON.stringify(metrics));
   check(r.scrollHeight>r.clientHeight,"File list does not scroll");
   check(!metrics.overflowX,"Horizontal overflow");
   const fullName=r.querySelector('[aria-current=true]');check(fullName?.textContent.includes("fully readable"),"Active filename truncated");
   const originalHeader=header.scrollTop,originalBody=host.querySelector(".fjg-vcca-panel-body").scrollTop;
   r.scrollTop=230;await wait();check(r.scrollTop>0&&header.scrollTop===originalHeader&&host.querySelector(".fjg-vcca-panel-body").scrollTop===originalBody,"Independent file scroll failed");
   check([...host.querySelectorAll(".fjg-vcca-global-shortcuts button")].every(e=>e.textContent.trim()&&e.scrollWidth<=e.clientWidth+2),"Clipped shortcut names");
  }
  const grid=getPanel().querySelector(".fjg-vcca-global-shortcuts");
  check(grid.hidden,"File-first default did not persist across sizes");
  click(getPanel(),"Show shortcuts");await wait(100);
  check(!grid.hidden&&[...grid.querySelectorAll("button")].every(e=>e.textContent.trim()&&e.scrollWidth<=e.clientWidth+2),"Show shortcuts lost a label");
  await q.openBrowserFile(app.vault.getFileByPath(b+"/Other file.md"));await until(()=>getPanel().querySelector(".fjg-vcca-title-row h3")?.textContent==="Pinned folder","Could not navigate with shortcuts expanded");
  check(!grid.hidden,"Navigating reset shortcut preference");
  await q.openBrowserFile(app.vault.getFileByPath(file));await until(()=>getPanel().querySelector(".fjg-vcca-title-row h3")?.textContent==="Active project folder","Could not return to active file");
  check(!grid.hidden,"Returning reset shortcut preference");
  click(getPanel(),"Collapse shortcuts");await wait(100);check(grid.hidden&&grid.contains(btn(getPanel(),"Quick Capture")),"Manual collapse did not hide all shortcuts");
  check(getPanel().querySelector("[data-global-action=home]").getBoundingClientRect().height>0,"Home disappeared when shortcuts collapsed");
  const old=rows().scrollTop;summary("Folder actions").click();check(summary("Folder actions").parentElement.open,"Folder action group did not open");
  const here=btn(getPanel(),"New note here");check(here?.title.includes(a),"Folder-specific label unclear");
  summary("Current note actions").click();check(summary("Current note actions").parentElement.open&&summary("Folder actions").parentElement.open,"Action sections are not independent");
  summary("Current note actions").click();check(summary("Folder actions").parentElement.open,"Closing note group also closed folder group");
  summary("Folder actions").click();check(all.every(n=>!summary(n).parentElement.open),"Closing groups failed");
  const savedScroll=rows().scrollTop;
  click(getPanel(),"Hide files");check(!rows()&&!browser().querySelector(".fjg-vcca-mode-row")&&!browser().querySelector(".fjg-vcca-current-context"),"Collapsed browser still takes up space");
  summary("Folder actions").click();summary("Current note actions").click();check(all.every(n=>summary(n).parentElement.open),"Action groups unavailable while browser collapsed");
  click(getPanel(),"Show files");check(rows()&&all.every(n=>summary(n).parentElement.open),"Browser reopening reset other sections");
  check(rows().scrollTop===savedScroll||rows().scrollTop>0,"Browser collapse lost scroll");
  click(getPanel(),"Hide files");
  await q.openBrowserFile(app.vault.getFileByPath(b+"/Other file.md"));await until(()=>getPanel().querySelector(".fjg-vcca-title-row h3")?.textContent==="Pinned folder","Hidden browser did not follow");
  check(!rows()&&all.every(n=>summary(n).parentElement.open),"Opening another note reset independent collapses");
  // With files hidden, expanded sections should hug their controls, not stretch
  // to equal fractions of the available height.
  Object.assign(host.style,{height:"850px",maxHeight:"850px"});await wait(100);
  const f=host.querySelector(".fjg-vcca-folder-actions"),n=host.querySelector(".fjg-vcca-target-actions");
  const gap=n.getBoundingClientRect().top-f.querySelector(".fjg-vcca-grid").getBoundingClientRect().bottom;
  check(gap>=-2&&gap<20,"Large gap between expanded action sections: "+gap);
  click(getPanel(),"Show shortcuts");
  const stable=()=>!rows()&&host.querySelector(".fjg-vcca-folder-actions").open&&host.querySelector(".fjg-vcca-target-actions").open&&!host.querySelector(".fjg-vcca-global-shortcuts").hidden;
  for(const shortcut of ["Recent","Bookmarks","Vault Control Center Home"]){
    click(host,shortcut);await until(()=>!q.sidebarSelection,"Shortcut did not clear active selection "+shortcut);
    await until(()=>host.querySelector(".fjg-vcca-empty-actions"),"Current note actions disappeared on "+shortcut);
    check(stable()&&!host.querySelector(".fjg-vcca-target-actions button"),"Stale actions or inconsistent collapse on "+shortcut);
  }
  click(host,"Folders");await until(()=>q.sidebarSelection?.folder?.isRoot(),"Folders shortcut did not reach vault root");
  await until(()=>host.querySelector(".fjg-vcca-target-actions summary")?.textContent==="Selected folder actions","Selected folder actions did not return");
  check(stable()&&!btn(host.querySelector(".fjg-vcca-target-actions"),"Copy link"),"Folder actions state changed or stale copy link");
  const remountHost=document.createElement("div");document.body.append(remountHost);const remount=q.mount(remountHost);
  try {check(remountHost.querySelector(".fjg-vcca-browser.is-collapsed")&&remountHost.querySelector(".fjg-vcca-target-actions").open&&remountHost.querySelector(".fjg-vcca-folder-actions").open&&!remountHost.querySelector(".fjg-vcca-global-shortcuts").hidden,"Remount reset manual section choices");}
  finally {q.unmount(remount);remountHost.remove();}
  click(host,"Collapse shortcuts");
  await q.openBrowserFile(app.vault.getFileByPath(file));await until(()=>getPanel().querySelector(".fjg-vcca-title-row h3")?.textContent==="Active project folder","Hidden browser did not return");
  click(getPanel(),"Show files");check(rows().querySelector("[aria-current=true]")?.dataset.path===file,"Reopened browser did not highlight active note");
  summary("Folder actions").click();summary("Current note actions").click();

  if(browser().querySelector(".fjg-vcca-browser-controls").hidden)click(getPanel(),"Folder controls");
  click(browser(),"Pin folder");
  if(mobileLayout){
   check(btn(getPanel(),"Folder controls").getAttribute("aria-label").includes("pinned"),"Pinned indication missing");
   check(!browser().querySelector(".fjg-vcca-browser-controls").hidden,"Pin action closed menu");
   click(getPanel(),"Parent folder");
   click(browser(),"Back");
   check(getPanel().querySelector(".fjg-vcca-title-row h3").textContent==="Active project folder","Mobile Back failed");
   click(browser(),"Forward");
   check(getPanel().querySelector(".fjg-vcca-title-row h3").textContent===root.split("/").pop(),"Mobile Forward failed");
  }else click(getPanel(),"Parent folder");
  await wait();[...rows().querySelectorAll(selector)].find(e=>e.dataset.path===b).click();await wait();
  check(target().title.includes(a),"Pinned folder changed active global note target");
  summary("Folder actions").click();check(btn(getPanel(),"New note here").title.includes(b),"Pinned folder action is not labeled correctly");
  bridge.shortcut=async(_leaf,action,selection)=>{captured.push({action,path:selection.folder.path,kind:"global"})};bridge.folderAction=async(_leaf,folder,action)=>{captured.push({action,path:folder.path,kind:"folder"})};
  target().click();await wait(250);btn(getPanel(),"New note here").click();await wait(250);
  check(captured.some(x=>x.kind==="global"&&x.path===a&&x.action==="new-note"),"Global new note action target wrong");
  check(captured.some(x=>x.kind==="folder"&&x.path===b&&x.action==="new-note"),"Browsed new note action target wrong");
  check(view.activePreviewFile?.path===file,"Sidebar tests remounted/changed reader");
  return JSON.stringify({pass:true,dimensions,targets:captured,compactMobileToolbar:mobileLayout,fileFirstDefault:true,independentSections:true,shortcutCount:11,activeFile:true});
 }finally{
  bridge.shortcut=oldShortcut;bridge.folderAction=oldFolder;
  if(host){if(mobileLayout&&!prevMobile)host.classList.remove("is-mobile");if(styles==null)host.removeAttribute("style");else host.setAttribute("style",styles);}
  document.body.classList.toggle("is-mobile",prevMobile);
  await view.closePreview({restoreFocus:false});const folder=app.vault.getFolderByPath(root);if(folder)await app.vault.trash(folder,true);
  await view.refresh();await view.setState(old,{});
 }
})().catch(e=>"FAIL "+e.stack)
