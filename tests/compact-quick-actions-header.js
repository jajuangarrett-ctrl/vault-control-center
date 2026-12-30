(async()=>{
 if(app.vault.getName()!=="obsidian-books-test")throw Error("Fixture only");
 const q=app.plugins.getPlugin("fjg-vault-center-companion"),p=app.plugins.getPlugin("vault-control-center"),w=app.workspace;
 const wait=(ms=80)=>new Promise(r=>setTimeout(r,ms)),check=(ok,m)=>{if(!ok)throw Error(m)},until=async(fn,m)=>{for(let i=0;i<50;i++){if(fn())return;await wait()}throw Error(m)};
 await p.openDashboard();const view=w.getLeavesOfType("fjg-vault-control-center")[0].view,old=view.getState();
 const file=app.vault.getFileByPath("QA Mobile Quick Actions/Target /Reading.md");check(file,"Missing synthetic note");
 await q.openBrowserFile(file);await q.openActions();await wait(200);
 const host=w.getLeavesOfType("fjg-vcc-companion-actions")[0].view.contentEl;
 const oldStyle=host.getAttribute("style"),oldMobile=host.classList.contains("is-mobile"),header=host.querySelector(".fjg-vcca-home-bar"),row=header.querySelector(".fjg-vcca-title-row"),title=row.querySelector("h3"),home=row.querySelector('[data-global-action="home"]'),toggle=row.querySelector(".fjg-vcca-shortcut-toggle"),grid=header.querySelector(".fjg-vcca-global-shortcuts");
 const originallyExpanded=!grid.hidden, dims=[];
 try{
  if(!grid.hidden)toggle.click();
  check(title.textContent==="Quick Actions"&&home.querySelector("svg")&&toggle.querySelector("svg"),"Heading or icons missing");
  check(!home.textContent.trim()&&!toggle.textContent.trim(),"Full-width labels still exist");
  check(home.getAttribute("aria-label")==="Vault Control Center Home"&&toggle.getAttribute("aria-label")==="Show shortcuts"&&toggle.getAttribute("aria-controls")===grid.id,"Missing accessibility name or target");
  check(header.children.length===2&&header.firstElementChild===row,"Old full-width rows were retained");
  for(const [width,height,mobile,font] of [[320,710,true,22],[390,680,true,18],[210,420,true,22],[296,600,false,16],[360,850,false,13]]){
   host.classList.toggle("is-mobile",mobile);Object.assign(host.style,{width:width+"px",height:height+"px",minHeight:"0",maxHeight:height+"px",minWidth:"0",maxWidth:width+"px"});host.style.setProperty("--font-ui-medium",font+"px");await wait(100);
   const r=row.getBoundingClientRect(),h=home.getBoundingClientRect(),t=toggle.getBoundingClientRect(),heading=title.getBoundingClientRect(),fileList=host.querySelector(".fjg-vcca-rows");
   check(Math.abs(h.top-t.top)<1&&Math.abs(h.top+h.height/2-heading.top-heading.height/2)<2,"Not on the same title line");
   check(h.width>=(mobile?44:32)&&t.width>=(mobile?44:32)&&h.height>=(mobile?44:32)&&t.height>=(mobile?44:32),"Controls too small");
   check(r.height<=(mobile?46:34)&&header.getBoundingClientRect().height<=(mobile?50:38),"Header still consumes extra rows");
   check(heading.width>0&&h.left>=heading.right-1&&t.left>=h.right-1&&t.right<=r.right+1,"Title row overflow");
   check(grid.hidden&&fileList.clientHeight>=65,"Files not usable while shortcuts collapsed");
   const saved=fileList.scrollTop,oldFile=view.activePreviewFile;
   toggle.click();await wait();check(!grid.hidden&&toggle.getAttribute("aria-expanded")==="true"&&toggle.getAttribute("aria-label")==="Collapse shortcuts","Icon did not expand grid");
   check(grid.querySelectorAll("button").length===11,"Lost shortcut buttons");
   if(mobile){check(grid.clientHeight>=90&&grid.clientHeight<=92,"Two-row mobile snap changed");check(getComputedStyle(grid).scrollSnapType==="y mandatory","Snap lost");}
   toggle.click();await wait();check(grid.hidden&&toggle.getAttribute("aria-expanded")==="false"&&view.activePreviewFile===oldFile&&fileList===host.querySelector(".fjg-vcca-rows"),"Collapse reset note or browser");
   dims.push({width,height,mobile,header:Math.round(header.getBoundingClientRect().height),files:fileList.clientHeight,button:Math.round(h.width),scroll:saved});
  }
  host.classList.add("is-mobile");toggle.click();await wait();
  await q.openBrowserFile(file);await until(()=>view.activePreviewFile===file,"Could not navigate");check(!grid.hidden&&header.querySelector(".fjg-vcca-shortcut-toggle")===toggle,"Context change replaced controls");
  toggle.click();home.click();await until(()=>view.route==="home"&&!view.activePreviewFile,"Home icon did not return to VCC Home");check(grid.hidden&&header.querySelector('[data-global-action="home"]')===home,"Home altered toggle state");
  return JSON.stringify({pass:true,dimensions:dims,home:true,accessibleToggle:true,mobileSnap:true,readingContextPreserved:true});
 }finally{host.classList.toggle("is-mobile",oldMobile);if(oldStyle===null)host.removeAttribute("style");else host.setAttribute("style",oldStyle);if(originallyExpanded===grid.hidden)toggle.click();await view.closePreview({restoreFocus:false});await view.setState(old,{});}
})().catch(e=>"FAIL "+e.stack)
