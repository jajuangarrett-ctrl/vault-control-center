// Real Obsidian PDF.js renderer, synthetic fixture only. Run with the Obsidian CLI.
(async()=>{
 if(app.vault.getName()!=="obsidian-books-test")throw Error("Fixture only");
 const p=app.plugins.getPlugin("vault-control-center"),w=app.workspace;
 const folder="QA PDF Preview",pdf=folder+"/Synthetic multi-page.pdf",md=folder+"/Sibling.md",bad=folder+"/Broken.pdf";
 const wait=(ms=100)=>new Promise(r=>setTimeout(r,ms)),until=async(fn,n=100)=>{for(let i=0;i<n;i++){if(fn())return true;await wait()}return false;}, check=(ok,m)=>{if(!ok)throw Error(m)};
 const roots=()=>{const a=[];w.iterateRootLeaves(l=>a.push(l));return a};
 await p.openDashboard();const leaf=w.getLeavesOfType("fjg-vault-control-center")[0],v=leaf.view,old=v.getState(),root=v.rootEl,oldWidth=root.style.width,wasMobile=document.body.classList.contains("is-mobile");
 const tabs=roots(),body=()=>v.previewPaneEl.querySelector(".fjg-vcc-preview-body"),embed=()=>body()?.querySelector(".fjg-vcc-pdf-embed"),results=[];
 try{
  await v.closePreview({restoreFocus:false});
  for(const width of [1040,740,390,320]){
   document.body.classList.toggle("is-mobile",width!==1040);root.style.width=width+"px";
   await p.companionBridge.previewFromNavigator(leaf,app.vault.getFileByPath(pdf));
   check(await until(()=>embed()?.querySelectorAll(".page").length===2 && !!embed()?.querySelector('.page[data-loaded="true"] canvas')),"PDF pages missing "+width+" "+body()?.textContent?.slice(0,160));
   check(!body().querySelector("iframe"),"Raw iframe remains");
   check(!body().querySelector(".fjg-vcc-pdf-status"),"Loading status not cleared");
   const scroller=embed().querySelector(".pdf-viewer-container"),page1=embed().querySelector(".page"),header=v.previewPaneEl.querySelector(".fjg-vcc-preview-header");
   const rect=header.getBoundingClientRect(),h=scroller.clientHeight;
   check(h>100 && scroller.scrollHeight>h,"Unscrollable PDF reader "+width+" "+JSON.stringify({h,scroll:scroller.scrollHeight,body:body().clientHeight}));
   check(scroller.clientWidth<=body().clientWidth+1,"PDF reader clips at "+width);
   check(page1.clientWidth > 80 && page1.clientWidth<=scroller.clientWidth+8,"PDF page does not fit "+width+" "+JSON.stringify([page1.clientWidth,scroller.clientWidth]));
   scroller.scrollTop=scroller.scrollHeight;await wait(350);
   check(await until(()=>embed().querySelector('.page[data-page-number="2"] .textLayer')?.textContent.includes("Synthetic PDF Reader QA page two")),"Second PDF page text not rendered");
   check(scroller.scrollTop>0 && header.getBoundingClientRect().top===rect.top,"Scrolling PDF moved VCC toolbar "+width);
   check(roots().every(l=>tabs.includes(l)),"Unexpected new tab");
   results.push({width,body:[body().clientWidth,body().clientHeight],pdf:[scroller.clientWidth,scroller.clientHeight],pages:embed().querySelectorAll(".page").length});
   await v.openPreview(md);check(await until(()=>body()?.classList.contains("fjg-vcc-preview-markdown")),"Markdown regression");
   check(!body().querySelector(".pdf-embed"),"Old PDF survived");
  }
  // A failed or unavailable file must never remain a silent blank pane.
  await v.openPreview(bad);check(await until(()=>!!body()?.querySelector(".fjg-vcc-pdf-status,.fjg-vcc-preview-fallback")),"No visible loading/error state");
  await v.openPreview(md);await v.openPreview(pdf);
  check(await until(()=>embed()?.querySelectorAll(".page").length===2 && !!embed()?.querySelector('.page[data-loaded="true"] canvas')),"PDF did not recover");
  return "PASS "+JSON.stringify(results)+"; native 2-page renderer, continuous scroll, folder/leaf navigation, error/loading status, Markdown and reopen.";
 }finally{await v.closePreview({restoreFocus:false});root.style.width=oldWidth;document.body.classList.toggle("is-mobile",wasMobile);await v.setState({...old,previewPath:""},{});}
})().catch(e=>"FAIL "+e.stack)
