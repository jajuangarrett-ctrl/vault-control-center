(async()=>{
 if(app.vault.getName()!=="obsidian-books-test")throw Error("Fixture only");
 const p=app.plugins.getPlugin("vault-control-center"),q=app.plugins.getPlugin("fjg-vault-center-companion"),w=app.workspace;
 const wait=ms=>new Promise(r=>setTimeout(r,ms)),check=(ok,msg)=>{if(!ok)throw Error(msg)};
 await p.openDashboard();const view=w.getLeavesOfType("fjg-vault-control-center")[0].view,old=view.getState();
 const root="02 Programs/Action pager QA "+Date.now(),file=root+"/Synthetic file.md";
 let host,oldStyle,previousMobile;
 try{
  await app.vault.createFolder(root);await app.vault.create(file,"# Synthetic note");
  for(let i=0;i<20;i++)await app.vault.create(root+"/Other "+i+".md","# example");
  await q.openBrowserFile(app.vault.getFileByPath(file));await q.openActions();await wait(250);
  host=w.getLeavesOfType("fjg-vcc-companion-actions")[0].view.contentEl;
  oldStyle=host.getAttribute("style");previousMobile=host.classList.contains("is-mobile");host.classList.add("is-mobile");
  const shortcuts=host.querySelector(".fjg-vcca-global-shortcuts");
  host.querySelector(".fjg-vcca-shortcut-toggle").click();
  for(const group of host.querySelectorAll(".fjg-vcca-actions-footer details"))group.querySelector("summary").click();
  const grids=[shortcuts,...host.querySelectorAll(".fjg-vcca-actions-footer .fjg-vcca-grid")];
  check(grids.length===3,"Missing action groups");
  const result=[];
  for(const [width,height] of [[320,710],[390,680],[280,500],[240,420],[210,420]]){
   Object.assign(host.style,{width:width+"px",height:height+"px",minHeight:"0",maxHeight:height+"px",minWidth:"0",maxWidth:width+"px"});host.style.setProperty("--font-ui-small","22px");await wait(120);
   const sizes=[];
   for(const grid of grids){
    const rows=[...grid.querySelectorAll("button")],style=getComputedStyle(grid),col=style.gridTemplateColumns.split(" ").length;
    check(col>=2&&col<=3,"Wrong column count");
    check(style.scrollSnapType==="y mandatory","Missing snap behavior");
    check(grid.clientHeight<=92&&grid.clientHeight>=90,"Not exactly two complete rows: "+grid.className+" "+grid.clientHeight);
    const first=rows[0].getBoundingClientRect();
    for(const row of rows){
     const rect=row.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(row.lastElementChild);
     check(Math.abs(rect.height-44)<1,"Card height mismatch "+row.textContent+" "+rect.height);
     check(Math.abs(rect.width-first.width)<1,"Card width mismatch");
     check([...range.getClientRects()].filter(r=>r.width>0).every(l=>l.top>=rect.top-1&&l.bottom<=rect.bottom+1&&l.left>=rect.left-1&&l.right<=rect.right+1),"Clipped action label: "+row.textContent+" width "+width);
    }
    check(grid.scrollWidth<=grid.clientWidth+1,"Horizontal overflow");
    grid.scrollTop=0;await wait(50);check(grid.scrollTop===0,"Can't reach first page");
    if(grid.scrollHeight>grid.clientHeight){
      grid.scrollBy({top:500,behavior:"smooth"});await wait(450);
      const end=grid.scrollTop;
      check(Math.abs(end-(grid.scrollHeight-grid.clientHeight))<2,"Last page unreachable");
      check(Math.abs(end/47-Math.round(end/47))<.05,"Final page not row aligned "+end);
      grid.scrollBy({top:-500,behavior:"smooth"});await wait(450);
      check(grid.scrollTop<2,"Cannot return to first page");
      // A deliberately partial scroll must settle at a complete row page.
      grid.scrollBy({top:60,behavior:"smooth"});await wait(450);const pos=grid.scrollTop;
      check(Math.abs(pos/47-Math.round(pos/47))<.05,"Partial scroll did not snap "+pos);
    }
    sizes.push({count:rows.length,cols:col,viewport:grid.clientHeight,scroll:grid.scrollHeight});
   }
   check(host.querySelector(".fjg-vcca-rows")?.clientHeight>=65,"Lost independently scrollable files");
   check(sizes.every(x=>x.cols===sizes[0].cols),"Different column counts");
   const body=host.querySelector(".fjg-vcca-panel-body");body.scrollTop=body.scrollHeight;await wait(50);
   const lastGrid=grids[2].getBoundingClientRect(),bodyRect=body.getBoundingClientRect();
   check(lastGrid.bottom<=bodyRect.bottom+2,"Current note actions not reachable");
   result.push({width,height,sizes,bodyScroll:body.scrollHeight>body.clientHeight});
  }
  return JSON.stringify({pass:true,result});
 }finally{
  if(host){host.classList.toggle("is-mobile",previousMobile);if(oldStyle==null)host.removeAttribute("style");else host.setAttribute("style",oldStyle);}
  await view.closePreview({restoreFocus:false});const folder=app.vault.getFolderByPath(root);if(folder)await app.vault.trash(folder,true);await view.refresh();await view.setState(old,{});
 }
})().catch(e=>"FAIL "+e.stack)
