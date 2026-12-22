(async()=>{
 if(app.vault.getName()!=="obsidian-books-test")throw Error("Fixture only");
 const vault=app.vault,plugin=app.plugins.getPlugin("vault-control-center"),omni=app.plugins.getPlugin("omnisearch");
 if(!omni?.api?.search)throw Error("Enable Omnisearch in fixture");
 const delay=(ms=100)=>new Promise(r=>setTimeout(r,ms)), assert=(v,m)=>{if(!v)throw Error(m)};
 await plugin.openDashboard();
 const view=app.workspace.getLeavesOfType("fjg-vault-control-center")[0].view, old=view.getState();
 const token="SearchQA"+Date.now(), contentToken="quokka"+Date.now(), folder="Synthetic"+token, file=folder+"/Example "+token+".md";
 const beforeWidth=view.rootEl.style.width;
 const root=()=>view.rootEl, input=(m)=>root().querySelectorAll(".fjg-vcc-global-field input")[m], rows=()=>[...root().querySelectorAll(".fjg-vcc-global-row")];
 const set=(m,q)=>{const el=input(m);el.focus();el.value=q;el.dispatchEvent(new Event("input",{bubbles:true}));};
 const until=async(f,n=40)=>{for(let i=0;i<n;i++){if(f())return true;await delay();}return false;};
 try{
  await vault.createFolder(folder);
  await vault.create(file,"# Fixture note\n"+contentToken);
  await view.refresh();
  view.navigate("areas");
  if(document.body.classList.contains("is-mobile"))view.rootEl.style.width="390px";
  else view.rootEl.style.width="1050px";
  await delay();
  const rects=[input(0).getBoundingClientRect(),input(1).getBoundingClientRect()];
  assert(rects[0].width>100&&rects[1].width>100&&rects[0].right<=rects[1].left,"Search fields overlap");
  set(0,token);
  assert(await until(()=>rows().length===2),"Name search should return folder and file "+rows().map(r=>r.dataset.path));
  assert(rows().some(r=>r.dataset.path===folder&&r.dataset.kind==="folder"),"Missing folder");
  rows().find(r=>r.dataset.path===folder).click();
  assert(await until(()=>view.route==="all-files"&&view.allFilesFolderPath===folder),"Folder must open inside VCC");
  set(0,token); assert(await until(()=>rows().length===2),"Missing results from Documents");
  rows().find(r=>r.dataset.path===file).click();
  assert(await until(()=>view.activePreviewFile?.path===file),"File must preview inside VCC");
  await view.closePreview({restoreFocus:false});
  set(0,contentToken);assert(await until(()=>root().querySelector(".fjg-vcc-global-result-head span").textContent.includes("0 file/folder")), "Name search must not find contents");
  let found=false;
  for(let i=0;i<30;i++){const results=await omni.api.search(contentToken); if(results.some(r=>r.path===file)){found=true;break;} await delay(400);}
  assert(found,"Omnisearch index did not observe the synthetic note");
  set(1,contentToken);
  assert(await until(()=>rows().some(r=>r.dataset.path===file)),"Omnisearch content result missing");
  assert(rows().every(r=>r.dataset.kind==="file"),"Omnisearch included folder");
  rows().find(r=>r.dataset.path===file).click();
  assert(await until(()=>view.activePreviewFile?.path===file),"Omnisearch must preview inside VCC");
  return "PASS real names+paths and indexed content; both open inside VCC; mobile="+document.body.classList.contains("is-mobile");
 }finally{
  view.rootEl.style.width=beforeWidth;
  await view.closePreview({restoreFocus:false});
  const f=vault.getFolderByPath(folder);if(f)await vault.delete(f,true);
  await view.refresh();await view.setState(old,{});
 }
})().catch(e=>"FAIL "+e.stack)
