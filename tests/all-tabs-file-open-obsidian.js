// Real native VCC route controls and embedded previews. Synthetic fixture vault only.
(async()=>{
 const vault=app.vault,w=app.workspace;if(vault.getName()!=="obsidian-books-test")throw Error("Fixture only");
 const p=app.plugins.getPlugin("vault-control-center");await p.openDashboard();
 const leaf=w.getLeavesOfType("fjg-vault-control-center")[0],v=leaf.view,old=v.getState(),oldPrograms=p.settings.programsFolder;
 const stamp="VCC Link QA "+Date.now(),program="02 Programs/"+stamp,area="03 Areas/"+stamp,task=program+"/QA Tasks",review="00 Inbox/"+stamp,ai=p.settings.aiFolders.emailQueue,people=p.settings.peopleFolder;
 const paths={program:program+"/Program note.md",area:area+"/Area note.md",task:task+"/Task note.md",review:review+"/Review note.md",reviewExcluded:"AI Team/Formatted_Notes/archived/"+stamp+"/Intake note.md",ai:ai+"/"+stamp+".md",people:people+"/"+stamp+".md",html:program+"/Interactive.html",linked:program+"/Linked note.md"};
 const createdFolders=[],createdFiles=[],results=[];const check=(ok,msg)=>{if(!ok)throw Error(msg)};
 const wait=(ms=80)=>new Promise(r=>setTimeout(r,ms)),until=async(fn,msg)=>{for(let i=0;i<80;i++){const r=fn();if(r)return r;await wait()}throw Error(msg)};
 const leaves=()=>{const x=[];w.iterateRootLeaves(l=>x.push(l));return x},origLeaves=leaves(),origStates=new Map(origLeaves.filter(l=>l!==leaf).map(l=>[l,l.getViewState()]));
 const safe=()=>check(leaves().length===origLeaves.length&&leaves().every(l=>origLeaves.includes(l))&&[...origStates].every(([l,state])=>l.getViewState().type===state.type&&l.getViewState().state?.file===state.state?.file),"Unexpected standard Obsidian tab or changed external leaf");
 const add=async(path,content)=>{const segs=path.split("/");segs.pop();let parent="";for(const s of segs){parent=parent?parent+"/"+s:s;if(!vault.getAbstractFileByPath(parent)){await vault.createFolder(parent);createdFolders.push(parent)}}check(!vault.getAbstractFileByPath(path),"Fixture collision");const f=await vault.create(path,content);createdFiles.push(f);return f;};
 const tab=async(label,route)=>{await v.closePreview({restoreFocus:false});v.previewDashboardHidden=false;v.rootEl.removeAttribute("data-preview-dashboard-hidden");const button=await until(()=>[...v.rootEl.querySelectorAll(".fjg-vcc-route-tab")].find(x=>x.textContent.trim()===label),"Missing tab "+label);button.click();await until(()=>v.route===route&&v.contentRegionEl.querySelector('[data-route="'+route+'"]'),"Route not rendered "+route);};
 const row=(path)=>[...v.contentRegionEl.querySelectorAll("[data-file-path]")].find(x=>x.dataset.filePath===path);
 const open=async(control,path,label,selector=".fjg-vcc-preview-markdown")=>{check(control,"Missing control: "+label);control.click();await until(()=>v.activePreviewFile?.path===path&&v.previewPaneEl?.querySelector(selector),"Did not open in VCC: "+label+" "+v.activePreviewFile?.path);safe();check(v.leaf===leaf&&leaf.view===v,"Replaced VCC leaf");results.push(label);};
 const openTop=async(path)=>{const result=await until(()=>row(path)||[...v.contentRegionEl.querySelectorAll(".fjg-vcc-live-folder-toggle")].find(x=>x.textContent.includes("Files at the top level")),"Folder files not rendered");if(result.getAttribute("aria-expanded")==="false")result.click();};
 const chooseRoot=(label)=>[...v.contentRegionEl.querySelectorAll(".fjg-vcc-select-row")].find(x=>x.querySelector(".fjg-vcc-row-title")?.textContent===label);
 try {
  p.settings.programsFolder="02 Programs";
  for(const [key,path] of Object.entries(paths)){
   const text=key==="html"?`<!doctype html><h1>Interactive fixture</h1><a id="local" target="_blank" href="Linked%20note.md">Local note</a><script>if(!localStorage.getItem('opened')){localStorage.setItem('opened','1');setTimeout(()=>document.getElementById('local').click(),1800)}</script>`
    :key==="program"?`# Program note\n\n[[${paths.linked}|Linked Markdown]]\n\n[Open URI](obsidian://open?vault=${encodeURIComponent(vault.getName())}&file=${encodeURIComponent(paths.linked)})`:"# Synthetic "+key;
   await add(path,text);
  }
  await until(()=>app.metadataCache.getFileCache(vault.getFileByPath(paths.program)),"Metadata not ready");
  await v.refresh();
  const item=path=>v.toDashboardFileItem(vault.getFileByPath(path));
  // Home latest file (explicitly seed a synthetic Recent row, no workspace history mutation).
  await tab("Home","home");v.data.recent=[item(paths.program),...v.data.recent.filter(x=>x.path!==paths.program)];v.renderContent();await open(row(paths.program),paths.program,"Home recent file");
  // In-note native Markdown links, then explicit vault URI.
  await open(v.previewPaneEl.querySelector("a.internal-link"),paths.linked,"Markdown wikilink");await v.goBackInPreview();await until(()=>v.activePreviewFile?.path===paths.program,"Back did not restore source");
  await open([...v.previewPaneEl.querySelectorAll("a")].find(a=>a.textContent==="Open URI"),paths.linked,"Markdown obsidian://open link");
  await tab("Areas","areas");let choose=chooseRoot(stamp);check(choose,"Area root absent");choose.click();await openTop(paths.area);await open(await until(()=>row(paths.area),"Area file absent"),paths.area,"Areas file");
  await tab("Programs","programs");choose=chooseRoot(stamp);check(choose,"Program root absent");choose.click();await openTop(paths.program);await open(await until(()=>row(paths.program),"Program file absent"),paths.program,"Programs file");
  await tab("Tasks","task-folders");choose=chooseRoot("QA Tasks");check(choose,"Tasks root absent");choose.click();await openTop(paths.task);await open(await until(()=>row(paths.task),"Task file absent"),paths.task,"Tasks file");
  // Fixture has no HTML Viewer provider. Serve the exact catalog item through
  // the real VCC card renderer to exercise default opening, not a mock preview.
  await tab("HTML","html");await wait(160);v.htmlCatalog={status:"ready",items:[{path:paths.html,title:"Interactive fixture",modifiedAt:Date.now()}],missing:0,capped:false};v.renderContent();
  await open(row(paths.html),paths.html,"HTML catalog page",".fjg-vcc-mobile-html-frame");
  await until(()=>v.activePreviewFile?.path===paths.linked&&v.previewPaneEl?.querySelector(".fjg-vcc-preview-markdown"),"HTML local link did not open in reader");safe();results.push("HTML local document link");
  await v.goBackInPreview();await until(()=>v.activePreviewFile?.path===paths.html&&v.previewPaneEl?.querySelector("iframe"),"HTML Back history failed");safe();results.push("HTML Back");
  await tab("AI Team","ai-team");v.renderContext().selectAiQueue("emailQueue");await open(await until(()=>row(paths.ai),"AI queue file absent"),paths.ai,"AI Team file");
  await tab("File Review","file-review");
  const findReview=path=>[...v.contentRegionEl.querySelectorAll(".fjg-vcc-review-row")].find(x=>x.querySelector(".fjg-vcc-review-path")?.textContent===path);
  await open(findReview(paths.review)?.querySelector(".fjg-vcc-review-path-link"),paths.review,"File Review path");
  await tab("File Review","file-review");await open(findReview(paths.review)?.querySelector(".fjg-vcc-review-filename"),paths.review,"File Review filename");
  await tab("File Review","file-review");await open(findReview(paths.reviewExcluded)?.querySelector(".fjg-vcc-review-filename"),paths.reviewExcluded,"File Review intake-only filename");
  await tab("Recent","recent");v.renderContext().setRecentFilter("all");v.data.recent=[item(paths.area),...v.data.recent.filter(x=>x.path!==paths.area)];v.renderContent();await open(row(paths.area),paths.area,"Recent file");
  await tab("Bookmarks","bookmarks");v.renderContext().setBookmarkFilter("all");v.data.bookmarks=[{type:"file",label:"Fixture bookmark",target:paths.program,displayTarget:paths.program,group:"Fixture"},{type:"folder",label:"Fixture folder",target:review,displayTarget:review,group:"Fixture"}];v.renderContent();await open(row(paths.program),paths.program,"Bookmarks file");
  await tab("Bookmarks","bookmarks");const folderBookmark=[...v.contentRegionEl.querySelectorAll("button")].find(b=>b.getAttribute("aria-label")==="Preview Fixture folder");await open(folderBookmark,paths.review,"Bookmarks folder file");
  await tab("People","people");await open(await until(()=>row(paths.people),"People file absent"),paths.people,"People agenda file");
  // Home's All Files subpage is another ordinary file-opening route.
  await tab("Home","home");const all=[...v.contentRegionEl.querySelectorAll("button")].find(b=>b.textContent.includes("All Files"));check(all,"All Files control missing");all.click();await until(()=>v.route==="all-files","All Files route missing");v.renderContext().selectVaultFolder(program);await openTop(paths.linked);await open(await until(()=>row(paths.linked),"All Files row missing"),paths.linked,"All Files file");
  await v.closePreview({restoreFocus:false});await openTop(paths.html);
  await open(row(paths.html),paths.html,"All Files HTML preview",".fjg-vcc-mobile-html-frame");
  await v.closePreview({restoreFocus:false});await openTop(paths.linked);
  await open(row(paths.linked),paths.linked,"All Files file after HTML");
  // The explicit native-tab escape hatch retains its separate command;
  // intercept the call rather than opening another fixture workspace tab.
  const escape=v.previewPaneEl.querySelector(".fjg-vcc-preview-open-tab");check(escape,"Explicit Open in tab missing");
  const nativeOpen=p.openVaultFileInTab;let explicitPath="";
  try{p.openVaultFileInTab=async path=>{explicitPath=path};escape.click();check(explicitPath===paths.linked,"Explicit button routed to wrong file");safe();}
  finally{p.openVaultFileInTab=nativeOpen;}
  results.push("Explicit Open in tab dispatch");
  for(const [label,route] of [["Automations","automations"],["Clipboard","clipboard"],["Settings","settings"]]){await tab(label,route);check(!v.contentRegionEl.querySelector("[data-file-path],a.internal-link"),label+" has unexpected file links");safe();results.push(label+" (no file-opening rows)");}
  return JSON.stringify({pass:true,results,noExtraTabs:true});
 } finally {
  await v.closePreview({restoreFocus:false});for(const l of leaves())if(!origLeaves.includes(l))l.detach();for(const [l,state] of origStates)if(l.getViewState().state?.file!==state.state?.file||l.getViewState().type!==state.type)await l.setViewState(state);
  p.settings.programsFolder=oldPrograms;
  for(const f of createdFiles)if(vault.getAbstractFileByPath(f.path)===f)await vault.trash(f,true);
  for(const path of createdFolders.reverse()){const f=vault.getFolderByPath(path);if(f&&!f.children.length)await vault.trash(f,true);}
  try{localStorage.removeItem("fjg-vcc-mobile-html:"+paths.html)}catch{}
  await v.refresh();await v.setState(old,{});
 }
})().catch(e=>"FAIL "+e.stack)
