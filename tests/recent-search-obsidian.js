(async()=>{
 if(app.vault.getName()!=="obsidian-books-test")throw Error("Fixture only");
 const p=app.plugins.getPlugin("vault-control-center"),w=app.workspace,nkey="fjg-vcc:recent-searches:v1:names",okey="fjg-vcc:recent-searches:v1:omni";
 const previous=[app.loadLocalStorage(nkey),app.loadLocalStorage(okey)];
 const delay=(ms=100)=>new Promise(r=>setTimeout(r,ms)),check=(v,m)=>{if(!v)throw Error(m)},until=async(f,m)=>{for(let i=0;i<50;i++){if(f())return;await delay()}throw Error(m)};
 await p.openDashboard();const leaf=w.getLeavesOfType("fjg-vault-control-center")[0],view=leaf.view,old=view.getState(),root=()=>view.rootEl;
 const origStyle=root().getAttribute("style"),origMobile=document.body.classList.contains("is-mobile");
 const input=(n=0)=>root().querySelectorAll(".fjg-vcc-global-field input")[n],clock=(n=0)=>root().querySelectorAll(".fjg-vcc-global-history-button")[n],title=()=>root().querySelector(".fjg-vcc-global-result-head [role=status]").textContent;
 const rows=()=>[...root().querySelectorAll(".fjg-vcc-global-history-row")],terms=()=>rows().map(r=>r.querySelector(".fjg-vcc-global-history-query").textContent),close=()=>root().querySelector('[aria-label="Close search results"]').click();
 const set=(term)=>{const e=input();e.focus();e.value=term;e.dispatchEvent(new Event("input",{bubbles:true}));};
 const folder="QA Recent Search "+Date.now(),file=folder+"/Final search target.md";
 try{
  app.saveLocalStorage(nkey,[]);app.saveLocalStorage(okey,["content-only fixture"]);
  await app.vault.createFolder(folder);await app.vault.create(file,"# Synthetic note");
  view.navigate("home");await view.refresh();await delay();
  input().value="";input().blur();input().focus();input().click();await until(()=>title()==="Recently searched","Blank search did not show recent list");
  check(rows().length===0,"Empty history not empty");
  // Intermediate keystrokes that never settle into an explicitly closed search
  // should not be retained as separate history terms.
  set("par");set("part");set("fixture 1");await until(()=>title().includes("result"),"Search did not finish");close();
  check(JSON.stringify(app.loadLocalStorage(nkey))===JSON.stringify(["fixture 1"]),"Partial query leaked into history");
  for(let i=2;i<=6;i++){set("fixture "+i);await until(()=>title().includes("result"),"Search did not settle "+i);close()}
  clock().click();await until(()=>title()==="Recently searched","Clock did not open history");
  check(JSON.stringify(terms())===JSON.stringify(["fixture 6","fixture 5","fixture 4","fixture 3","fixture 2"]),"Expected five recent queries "+JSON.stringify(terms()));
  rows()[3].click();await until(()=>input().value==="fixture 3"&&title().includes("result"),"History row did not rerun search");close();
  set("  FIXTURE   3  ");await until(()=>title().includes("result"),"Repeated query did not settle");close();clock().click();
  check(terms().length===5&&terms()[0]==="FIXTURE 3"&&terms().filter(x=>x.toLowerCase()==="fixture 3").length===1,"Case/space duplicate not normalized");
  clock(1).click();check(terms().length===1&&terms()[0]==="content-only fixture","Omnisearch mixed with name queries");
  clock().click();check(terms()[0]==="FIXTURE 3","Name history not restored");
  close();set("Final search target");await until(()=>root().querySelector('.fjg-vcc-global-row[data-path="'+file+'"]'),"Fixture results missing");
  root().querySelector('.fjg-vcc-global-row[data-path="'+file+'"]').click();await until(()=>view.activePreviewFile?.path===file,"History changed normal preview behavior");
  await view.closePreview({restoreFocus:false});await view.refresh();view.navigate("home");await delay();
  clock().click();check(terms()[0]==="Final search target","History lost on preview or view remount");
  // Verify mobile presentation at 320px with large query labels.
  document.body.classList.add("is-mobile");
  root().style.width="320px";root().style.maxWidth="320px";await delay();
  check(root().querySelector(".fjg-vcc-global-results").scrollWidth<=root().querySelector(".fjg-vcc-global-results").clientWidth+1,"Recent dropdown overflows at mobile width");
  check(rows().every(r=>r.getBoundingClientRect().height>=44),"Mobile rows too short");
  root().querySelector('[aria-label="Clear recent searches"]').click();check(rows().length===0,"Clear history failed");
  check(app.loadLocalStorage(okey)[0]==="content-only fixture","Clearing names also cleared Omni");
  return JSON.stringify({pass:true,limit:5,reuse:true,dedup:true,omitPartials:true,preview:true,remount:true,mobileWidth:320,clearScoped:true});
 }finally{
  document.body.classList.toggle("is-mobile",origMobile);
  if(origStyle===null)root().removeAttribute("style");else root().setAttribute("style",origStyle);
  close();await view.closePreview({restoreFocus:false});await view.setState(old,{});
  const f=app.vault.getFolderByPath(folder);if(f)await app.vault.trash(f,true);
  app.saveLocalStorage(nkey,previous[0]);app.saveLocalStorage(okey,previous[1]);
 }
})().catch(e=>"FAIL "+e.stack)
