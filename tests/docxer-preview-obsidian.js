// Run against the real Obsidian fixture only, with generated synthetic documents.
(async()=>{
  if(app.vault.getName()!=="obsidian-books-test")throw Error("Fixture only");
  const plugin=app.plugins.getPlugin("vault-control-center"),w=app.workspace;
  const pause=(ms=100)=>new Promise(r=>setTimeout(r,ms));
  const until=async(predicate)=>{for(let i=0;i<100;i++){if(predicate())return true;await pause();}return false;};
  const assert=(ok,msg)=>{if(!ok)throw Error(msg)};
  const folder="QA Word Preview",documentPath=folder+"/Word Preview.docx",bad=folder+"/Broken.docx",md=folder+"/Sibling.md";
  await plugin.openDashboard();
  const leaf=w.getLeavesOfType("fjg-vault-control-center")[0],view=leaf.view,old=view.getState();
  const roots=()=>{const a=[];w.iterateRootLeaves(l=>a.push(l));return a};
  const docxer=app.plugins.getPlugin("docxer");
  assert(docxer,"Fixture Docxer not enabled");
  const tabs=roots();
  try{
    // Select through the folder browser; preview uses the Docxer embed.
    await view.refresh();
    await plugin.companionBridge.previewFromNavigator(leaf,app.vault.getFileByPath(md));
    const row=()=>[...view.contentRegionEl.querySelectorAll("[data-file-path]")].find(e=>e.dataset.filePath===documentPath);
    assert(await until(()=>row()),"Word row missing from the folder overview");
    row().click();
    const body=()=>view.previewPaneEl.querySelector(".fjg-vcc-preview-body");
    assert(await until(()=>body()?.querySelector(".docx-wrapper section.docx")),"Word renderer did not mount: "+body()?.textContent?.slice(0,300));
    assert(body().textContent.includes("Synthetic Word Preview QA"),"Word heading omitted");
    assert(body().querySelector("table")?.textContent.includes("Example 2"),"Word table missing");
    assert(body().textContent.includes("Second page"),"Second page missing");
    assert(view.allFilesFolderPath===folder,"Folder context lost");
    assert(roots().every(l=>tabs.includes(l)),"Unexpected new root tab");
    const wrapper=body().querySelector(".docx-wrapper"),page=wrapper.querySelector("section.docx");
    await pause(500);
    const layout={width:body().clientWidth,scrollWidth:body().scrollWidth,pageWidth:page.getBoundingClientRect().width,scale:wrapper.style.transform,pages:wrapper.querySelectorAll("section.docx").length,left:Math.round(page.getBoundingClientRect().left-body().getBoundingClientRect().left),right:Math.round(body().getBoundingClientRect().right-page.getBoundingClientRect().right),height:Math.round(wrapper.getBoundingClientRect().height),scrollHeight:body().scrollHeight};
    // Existing Markdown preview remains untouched.
    await view.openPreview(md);
    assert(await until(()=>body()?.classList.contains("fjg-vcc-preview-markdown")),"Markdown regression");
    assert(!body().querySelector(".docx-wrapper"),"Old Word preview remained");
    // Corrupt Word document shows the existing safe preview error.
    await view.openPreview(bad);
    assert(await until(()=>body()?.querySelector(".fjg-vcc-preview-fallback")),"Corrupt document did not show safe fallback");
    // Disabled Docxer offers instructions, without destroying the dashboard.
    await app.plugins.disablePlugin("docxer");
    assert(!app.plugins.getPlugin("docxer"),"Docxer still loaded");
    await view.openPreview(documentPath);
    assert(await until(()=>body()?.textContent.includes("Word preview requires Docxer")),"Disabled Docxer fallback missing: "+body()?.textContent?.slice(0,300));
    await app.plugins.enablePlugin("docxer");
    await view.openPreview(md);
    await view.openPreview(documentPath);
    assert(await until(()=>body()?.querySelector(".docx-wrapper")),"Word preview did not recover");
    return "PASS "+(document.body.classList.contains("is-mobile")?"mobile":"desktop")+": Docxer heading, table, second page; folder retained; no extra tab; Markdown, corrupt DOCX, disabled-plugin fallback and recovery. "+JSON.stringify(layout);
  }finally{
    if(!app.plugins.getPlugin("docxer"))await app.plugins.enablePlugin("docxer");
    await view.closePreview({restoreFocus:false});await view.setState(old,{});
  }
})().catch(e=>"FAIL "+e.stack)
