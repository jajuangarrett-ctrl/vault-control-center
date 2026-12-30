(async()=>{
 if(app.vault.getName()!=="obsidian-books-test")throw Error("Fixture only");
 const p=app.plugins.getPlugin("vault-control-center"),q=app.plugins.getPlugin("fjg-vault-center-companion"),w=app.workspace;
 const wait=ms=>new Promise(r=>setTimeout(r,ms)),check=(ok,msg)=>{if(!ok)throw Error(msg)};
 await p.openDashboard();const view=w.getLeavesOfType("fjg-vault-control-center")[0].view,old=view.getState();
 const root="02 Programs/Desktop action rows QA "+Date.now(),file=root+"/Synthetic file.md";
 let host,oldStyle,wasMobile,wasShortcuts,wasBrowser,wasGroups;
 try{
  await app.vault.createFolder(root);await app.vault.create(file,"# Synthetic note");
  for(let i=0;i<12;i++)await app.vault.create(root+"/Other "+i+".md","# example");
  await q.openBrowserFile(app.vault.getFileByPath(file));await q.openActions();await wait(400);
  host=w.getLeavesOfType("fjg-vcc-companion-actions")[0].view.contentEl;
  oldStyle=host.getAttribute("style");wasMobile=host.classList.contains("is-mobile");host.classList.remove("is-mobile");
  const find=(label)=>[...host.querySelectorAll("button")].find(b=>(b.textContent.trim()===label||b.getAttribute("aria-label")===label));
  wasShortcuts=host.querySelector(".fjg-vcca-global-shortcuts").hidden;
  if(!wasShortcuts)find("Collapse shortcuts").click();
  wasBrowser=!!host.querySelector(".fjg-vcca-browser.is-collapsed");
  if(wasBrowser)find("Show files").click();
  const groups=[...host.querySelectorAll(".fjg-vcca-actions-footer details")];
  wasGroups=groups.map(g=>g.open);for(const g of groups)if(!g.open)g.querySelector("summary").click();
  const result=[];
  for(const [width,height,font] of [[296,357,13],[296,600,16],[380,700,22],[592,714,24],[210,420,16]]){
   Object.assign(host.style,{width:width+"px",height:height+"px",minHeight:"0",maxHeight:height+"px",minWidth:"0",maxWidth:width+"px"});
   host.style.setProperty("--font-ui-small",font+"px");await wait(120);
   const body=host.querySelector(".fjg-vcca-panel-body"),footer=host.querySelector(".fjg-vcca-actions-footer"),fileRows=host.querySelector(".fjg-vcca-rows");
   check(fileRows?.clientHeight>=65,"Missing usable independent file list");
   check(footer.scrollHeight<=footer.clientHeight+2,"Footer clips actions: "+JSON.stringify({width,height,font,h:footer.clientHeight,scroll:footer.scrollHeight}));
   for(const g of groups){
    const grid=g.querySelector(".fjg-vcca-grid"),rows=[...grid.querySelectorAll("button")],gr=grid.getBoundingClientRect(),dr=g.getBoundingClientRect();
    check(g.scrollHeight<=g.clientHeight+2,"Group clips action rows: "+g.className+" "+JSON.stringify({width,height,font,h:g.clientHeight,scroll:g.scrollHeight}));
    check(grid.scrollWidth<=grid.clientWidth+2,"Grid horizontal overflow");
    check(dr.bottom>=gr.bottom-1,"Grid clipped beneath next heading");
    for(const row of rows){
     const rect=row.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(row.lastElementChild);
     check([...range.getClientRects()].filter(r=>r.width>0).every(l=>l.top>=rect.top-1&&l.bottom<=rect.bottom+1&&l.left>=rect.left-1&&l.right<=rect.right+1),"Clipped label: "+row.textContent+" "+width);
    }
    for(const label of g===groups[0]?["Copy Markdown index","Folder System Path"]:["File System Path"]){
      const b=find(label);check(b&&g.contains(b)&&!b.disabled,"Missing "+label);
      b.scrollIntoView({block:"nearest"});await wait(80);
      const br=b.getBoundingClientRect(),sr=body.getBoundingClientRect();
      check(br.top>=sr.top-2&&br.bottom<=sr.bottom+2,"Cannot scroll full button into view: "+label+" "+width);
    }
   }
   result.push({width,height,font,groups:groups.map(g=>({height:g.clientHeight,scroll:g.scrollHeight})),body:body.clientHeight,fileList:fileRows.clientHeight});
  }
  return JSON.stringify({pass:true,result});
 }finally{
  if(host){
   const g=[...host.querySelectorAll(".fjg-vcca-actions-footer details")];if(wasGroups)g.forEach((e,i)=>{if(e.open!==wasGroups[i])e.querySelector("summary").click()});
   if(wasBrowser&&!host.querySelector(".fjg-vcca-browser.is-collapsed"))[...host.querySelectorAll("button")].find(b=>b.textContent.trim()==="Hide files")?.click();
   if(wasShortcuts===false&&host.querySelector(".fjg-vcca-global-shortcuts").hidden)host.querySelector(".fjg-vcca-shortcut-toggle").click();
   host.classList.toggle("is-mobile",wasMobile);if(oldStyle==null)host.removeAttribute("style");else host.setAttribute("style",oldStyle);
  }
  await view.closePreview({restoreFocus:false});const folder=app.vault.getFolderByPath(root);if(folder)await app.vault.trash(folder,true);await view.refresh();await view.setState(old,{});
 }
})().catch(e=>"FAIL "+e.stack)
