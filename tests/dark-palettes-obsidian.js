(async()=>{
 if(app.vault.getName()!=="obsidian-books-test")throw Error("Fixture only");
 const plugin=app.plugins.getPlugin("vault-control-center"), w=app.workspace, q=app.plugins.getPlugin("fjg-vault-center-companion");
 const pause=(ms=100)=>new Promise(r=>setTimeout(r,ms));
 const until=async(p)=>{for(let i=0;i<60;i++){if(p())return true;await pause()}return false;};
 const assert=(ok,msg)=>{if(!ok)throw Error(msg)};
 const bg=(el)=>getComputedStyle(el).backgroundColor;
 const ink=(el)=>getComputedStyle(el).color;
 const rgb=(hex)=>"rgb("+[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)).join(", ")+")";
 const old={theme:plugin.settings.theme,darkPalette:plugin.settings.darkPalette,applyShellTheme:plugin.settings.applyShellTheme};
 const palettes=[["slate-blue","#35475C","#40556C","#536B83"],["eucalyptus","#35483F","#405B4E","#526E5E"],["dusty-plum","#454052","#514A62","#615775"],["mineral-gray","#3D434A","#4B535C","#5A646F"],["vault-duo","#141414","#141414","#1C1C1D"]];
 const folder="QA Dark Palette "+Date.now(), path=folder+"/Reading.md";
 await plugin.openDashboard();
 const leaf=w.getLeavesOfType("fjg-vault-control-center")[0],v=leaf.view,state=v.getState();
 const settingsSelect=()=>v.contentRegionEl.querySelector('select[data-vcc-dark-palette-select]');
 const previewBody=()=>v.previewPaneEl.querySelector(".fjg-vcc-preview-body");
 const companion=()=>w.getLeavesOfType("fjg-vcc-companion-actions")[0]?.view.contentEl?.querySelector(".fjg-vcca-panel");
 const results=[];
 try{
   await app.vault.createFolder(folder);
   await app.vault.create(path,"# Readable Heading\n\nWhite body text with [a link](https://example.com).\n\n> [!warning] Warning title\n> Warning details.\n\n| Header | Details |\n|---|---|\n| A | B |");
   plugin.settings.theme="dark";plugin.settings.applyShellTheme=true;plugin.applyTheme();
   await q.openActions();await pause(300);await w.revealLeaf(leaf);await v.refresh();v.navigate("settings");await pause(350);
   assert(await until(()=>settingsSelect()),"Settings dropdown missing");
   assert([...settingsSelect().options].map(o=>o.value).join(",")==="original,slate-blue,eucalyptus,dusty-plum,mineral-gray,vault-duo","Wrong theme options");
   assert(settingsSelect().getBoundingClientRect().width>0,"Settings control hidden");
   await v.openPreview(path);assert(await until(()=>previewBody()?.querySelector("table")),"Preview content not loaded");
   const doc=previewBody(), table=doc.querySelector("table");
   for(const [id,chrome,reading,raised] of palettes){
     const select=settingsSelect();assert(select,"Settings dropdown disappeared");
     select.value=id;select.dispatchEvent(new Event("change",{bubbles:true}));
     assert(await until(()=>plugin.settings.darkPalette===id&&document.body.dataset.fjgVccDarkPalette===id),"Selection did not activate "+id);
     await pause(200);
     assert(v.rootEl.dataset.darkPalette===id,"Root palette mismatch "+id);
     assert(bg(v.rootEl)===rgb(chrome),"Canvas "+id+" "+bg(v.rootEl));
     assert(bg(doc)===rgb(reading),"Reading surface "+id+" "+bg(doc));
     assert(ink(doc.querySelector("h1"))==="rgb(255, 255, 255)","Heading not white "+id+" "+ink(doc.querySelector("h1")));
     assert(ink(doc)==="rgb(255, 255, 255)","Text not white "+id);
     assert(bg(doc.querySelector("th"))===rgb(id==="vault-duo"?"#19191A":raised),"Table header not matching "+id+" "+bg(doc.querySelector("th")));
     assert(ink(doc.querySelector(".callout-title"))==="rgb(255, 255, 255)","Callout text illegible "+id);
     assert(bg(doc.querySelector(".callout-title"))===rgb(raised),"Callout title surface not matching "+id+" "+bg(doc.querySelector(".callout-title")));
     assert(doc===previewBody()&&doc.querySelector("table")===table,"Theme switch rebuilt document");
     assert(companion(),"Quick Actions missing");
     assert(bg(companion())===rgb(chrome),"Quick Actions canvas not matching "+id+" "+bg(companion()));
     const b=companion().querySelector("button[data-global-action]");assert(!!b,"Missing button");
     assert(ink(b)==="rgb(255, 255, 255)" && bg(b)===rgb(raised),"Quick Actions button mismatch "+id+" "+bg(b)+" "+ink(b));
     const explorer=document.querySelector(".workspace-leaf-content[data-type=file-explorer] .nav-folder-title");
     if(explorer)assert(ink(explorer)==="rgb(255, 255, 255)","Native explorer contrast regressed "+id);
     const saved=JSON.parse(await app.vault.adapter.read(".obsidian/plugins/vault-control-center/data.json"));
     assert(saved.darkPalette===id,"Palette was not saved: "+id);
     results.push(id);
   }
   // Shell off: dashboard and companion keep their colors, global shell variables removed.
   plugin.settings.applyShellTheme=false;plugin.applyTheme();await pause();
   assert(!document.body.classList.contains("fjg-vcc-shell-enabled"),"Shell opt-out failed");
   assert(bg(doc)===rgb("#141414")&&bg(companion())===rgb("#141414"),"Shell opt-out changed plugin palettes");
   // Use real existing Light/Dark header toggle, then verify saved palette returns.
   v.rootEl.querySelector(".fjg-vcc-theme-toggle").click();
   assert(await until(()=>plugin.settings.theme==="light" && !document.body.hasAttribute("data-fjg-vcc-dark-palette")),"Light toggle failed");
   assert(plugin.settings.darkPalette==="vault-duo","Light toggle erased palette");
   await pause(250);
   v.rootEl.querySelector(".fjg-vcc-theme-toggle").click();
   assert(await until(()=>plugin.settings.theme==="dark"&&document.body.dataset.fjgVccDarkPalette==="vault-duo"),"Dark palette didn't return");
   await pause(300);
   await plugin.setDarkPalette("original");assert(!document.body.hasAttribute("data-fjg-vcc-dark-palette"),"Original navy leaked palette");
   assert(getComputedStyle(v.rootEl).getPropertyValue("--vcc-canvas").trim()==="#0a1238","Original navy changed");
   // Verify Word paper remains white in a colored palette.
   const word=app.vault.getFileByPath("QA Word Preview/Word Preview.docx");
   if(word&&app.plugins.getPlugin("docxer")){
     await plugin.setDarkPalette("slate-blue");await v.openPreview(word.path);
     assert(await until(()=>previewBody()?.querySelector("section.docx")),"Docxer didn't render");
     assert(bg(previewBody().querySelector("section.docx"))==="rgb(255, 255, 255)","Word page recolored");
   }
   return "PASS "+(document.body.classList.contains("is-mobile")?"mobile":"desktop")+": "+results.join(", ")+"; persisted; preview unchanged, callout/table/companion/readability and original/light/shell opt-out; Docxer paper unchanged.";
 }finally{
   Object.assign(plugin.settings,old);await plugin.saveSettings();plugin.applyTheme();
   await v.closePreview({restoreFocus:false});const f=app.vault.getFolderByPath(folder);if(f)await app.vault.delete(f,true);
   await v.refresh();await v.setState(state,{});
 }
})().catch(e=>"FAIL "+e.stack)
