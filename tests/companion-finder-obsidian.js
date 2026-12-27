// Run only in the isolated fixture vault. Real Finder folder/file behavior
// is additionally verified interactively; this checks both entry points
// and ensures the true active note (VCC or native editor) is forwarded.
(async()=>{
 if(app.vault.getName()!=="obsidian-books-test")throw Error("Fixture only");
 const w=app.workspace,host=app.plugins.getPlugin("vault-control-center"),quick=app.plugins.getPlugin("fjg-vault-center-companion");
 const dir=app.vault.getFolderByPath("QA Mobile Quick Actions/Target "), file=app.vault.getFileByPath(dir.path+"/Same.txt");
 const assert=(v,m)=>{if(!v)throw Error(m)},delay=(ms=250)=>new Promise(r=>setTimeout(r,ms));
 await host.openDashboard();const leaf=w.getLeavesOfType("fjg-vault-control-center")[0],view=leaf.view,old=view.getState();
 const panel=()=>w.getLeavesOfType("fjg-vcc-companion-actions")[0]?.view.contentEl;
 const label=quick.finderLabel;
 const button=root=>[...(root?.querySelectorAll("button")??[])].find(b=>b.textContent.trim()===label);
 const sheet=()=>document.querySelector(".fjg-vcca-quick-sheet");
 let captured=[], plain;
 const original=quick.revealInFinder;
 quick.revealInFinder=async item=>{captured.push(item)};
 try{
  await view.companionReveal(dir);if(view.activePreviewFile)await view.closePreview({restoreFocus:false});
  await quick.openActions();await delay();
  if(!quick.canRevealInFinder){
    assert(!button(panel()),"Mobile sidebar exposes Finder");
    quick.openQuickActions(leaf);await delay();
    assert(!button(sheet()),"Mobile sheet exposes Finder");
    return "PASS mobile Finder omission in sidebar and sheet";
  }
  const b=button(panel());assert(b&&!b.disabled&&b.previousElementSibling?.textContent.trim()==="Copy Relative Path","Folder Finder button not beside Copy Relative Path");b.click();await delay();
  assert(captured.pop()===dir,"Folder action sent wrong object");
  await view.companionPreview(file);await delay();
  assert(button(panel()),"File action missing");button(panel()).click();await delay();
  assert(captured.pop()===file&&view.activePreviewFile===file,"File action targeted wrong item or replaced preview");
  quick.openQuickActions(leaf);await delay();assert(button(sheet()),"Desktop sheet action missing");
  button(sheet()).click();await delay();
  assert(captured.pop()===file&&!sheet(),"Sheet did not dismiss and reveal exact file");
  plain=w.getLeaf("tab");await plain.openFile(app.vault.getFileByPath(dir.path+"/Reading.md"));w.setActiveLeaf(plain,{focus:true});await delay();
  button(panel()).click();await delay();
  assert(captured.pop()===plain.view.file&&plain.view.file.name==="Reading.md","Native editor did not supply its actual context");
  return "PASS folder, file, desktop sheet, active native context, copy-path placement";
 }finally{
  quick.revealInFinder=original;sheet()?.querySelector(".fjg-vcca-sheet-close")?.click();plain?.detach();
  if(view.activePreviewFile)await view.closePreview({restoreFocus:false});
  await view.setState(old,{});
 }
})().catch(e=>"FAIL "+e.stack)
