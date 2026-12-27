(async()=>{
 if(app.vault.getName()!=="obsidian-books-test")throw Error("Fixture only");
 const p=app.plugins.getPlugin("vault-control-center"),q=app.plugins.getPlugin("fjg-vault-center-companion"),w=app.workspace;
 const wait=ms=>new Promise(r=>setTimeout(r,ms)),check=(ok,msg)=>{if(!ok)throw Error(msg)};
 await p.openDashboard();const view=w.getLeavesOfType("fjg-vault-control-center")[0].view,old=view.getState();
 const root="02 Programs/Filename layout QA "+Date.now();
 const names=["2026-09-16 Fictional Project Planning Cycle and Workshop Group Coordination.md","2026-11-23_Email_Fw - Fictional Workshop Newsletter 2026-12.md","03_AINote_Fictional Workshop Updates.md","2026-12-04_Email_Fw - Fictional Workshop Newsletter.md","Extraordinarily_long_filename_without_any_spaces_or_breakpoints_to_test_wrapping.md","Short.md"];
 let host,style,oldStyle,previousMobile;
 try{
  await app.vault.createFolder(root);
  await app.vault.createFolder(root+"/Fictional Planning Team Tasks and Long Folder Name");
  for(const name of names)await app.vault.create(root+"/"+name,"# Synthetic note");
  await q.openBrowserFile(app.vault.getFileByPath(root+"/"+names[0]));await q.openActions();await wait(250);
  host=w.getLeavesOfType("fjg-vcc-companion-actions")[0].view.contentEl;
  oldStyle=host.getAttribute("style");previousMobile=host.classList.contains("is-mobile");
  host.classList.add("is-mobile");
  // A mobile host/theme can impose a fixed native button height even when
  // the label wraps. Reproduce this independently of the desktop defaults.
  style=document.createElement("style");style.textContent=".is-mobile button {height:44px!important;max-height:44px!important;}";document.head.append(style);
  const dimensions=[];
  for(const [width,height,fs] of [[320,580,18],[320,580,22],[280,440,22],[240,420,24],[390,700,22]]){
   Object.assign(host.style,{width:width+"px",height:height+"px",minHeight:"0",maxHeight:height+"px",minWidth:"0",maxWidth:width+"px"});host.style.setProperty("--font-ui-small",fs+"px");await wait(100);
   const list=host.querySelector(".fjg-vcca-rows");check(list,"Missing list");
   const rows=[...list.querySelectorAll("button[data-path]")];check(rows.length===names.length+1,"Missing entries");
   let last=null,multi=0,shortHeight=0;
   for(const row of rows){
    const rect=row.getBoundingClientRect(),label=row.lastElementChild,range=document.createRange();range.selectNodeContents(label);
    const lines=[...range.getClientRects()].filter(r=>r.width>0&&r.height>0);
    check(lines.length>0,"Label missing");
    check(rect.height>=43.5,"Touch target too small");
    check(lines.every(l=>l.top>=rect.top-1&&l.bottom<=rect.bottom+1&&l.left>=rect.left-1&&l.right<=rect.right+1),"Filename spills outside its row: "+row.textContent+" "+JSON.stringify({width,fs,row:rect.height,lines:lines.map(l=>[Math.round(l.top-rect.top),Math.round(l.bottom-rect.top)])}));
    if(last)check(rect.top>=last.bottom+1,"Rows overlap");
    if(lines.length>1)multi++;
    if(row.textContent==="Short.md")shortHeight=rect.height;
    last=rect;
   }
   check(multi>0,"Expected wrapped names");check(shortHeight<=Math.max(52,fs*1.3+14),"Short rows wasted space");
   check(list.scrollWidth<=list.clientWidth+2,"Horizontal scroll");
   check(list.scrollHeight>list.clientHeight,"Long list does not scroll");
   check(list.querySelector('[aria-current=true]')?.dataset.path===root+"/"+names[0],"Selected file lost");
   dimensions.push({width,height,font:fs,multiline:multi,shortHeight:Math.round(shortHeight),fileArea:Math.round(list.clientHeight)});
  }
  return JSON.stringify({pass:true,dimensions});
 }finally{
  style?.remove();if(host){host.classList.toggle("is-mobile",previousMobile);if(oldStyle==null)host.removeAttribute("style");else host.setAttribute("style",oldStyle);}
  await view.closePreview({restoreFocus:false});const folder=app.vault.getFolderByPath(root);if(folder)await app.vault.trash(folder,true);await view.refresh();await view.setState(old,{});
 }
})().catch(e=>"FAIL "+e.stack)
