(async()=>{
 if(app.vault.getName()!=="obsidian-books-test")throw Error("Fixture only");
 const q=app.plugins.getPlugin("fjg-vault-center-companion"),p=app.plugins.getPlugin("vault-control-center"),w=app.workspace;
 const wait=(ms=90)=>new Promise(r=>setTimeout(r,ms)),check=(ok,m)=>{if(!ok)throw Error(m)},until=async(fn,m)=>{for(let i=0;i<50;i++){if(fn())return;await wait()}throw Error(m)};
 await p.openDashboard();const view=w.getLeavesOfType("fjg-vault-control-center")[0].view,old=view.getState();
 const file=app.vault.getFileByPath("QA Mobile Quick Actions/Target /Reading.md");check(file,"Missing synthetic note");
 await q.openBrowserFile(file);await q.openActions();await wait(200);
 const host=w.getLeavesOfType("fjg-vcc-companion-actions")[0].view.contentEl;
 const oldStyle=host.getAttribute("style"),oldMobile=host.classList.contains("is-mobile"),header=host.querySelector(".fjg-vcca-home-bar"),row=header.querySelector(".fjg-vcca-title-row"),title=row.querySelector("h3"),home=row.querySelector('[data-global-action="home"]'),toggle=row.querySelector(".fjg-vcca-shortcut-toggle"),grid=header.querySelector(".fjg-vcca-global-shortcuts");
 const files=()=>host.querySelector(".fjg-vcca-rows"),more=()=>row.querySelector('[aria-label^="Folder controls"]'),up=()=>row.querySelector('[aria-label="Parent folder"]'),fileToggle=()=>row.querySelector(".fjg-vcca-browser-toggle"),controls=()=>host.querySelector(".fjg-vcca-browser-controls");
 const originallyExpanded=!grid.hidden, dims=[];
 try{
  if(!grid.hidden)toggle.click();
  if(!files())fileToggle().click();
  if(more().getAttribute("aria-expanded")==="true")more().click();
  check(title.textContent===file.parent.name&&title.title===file.parent.path,"Live folder name missing");
  check(home.getAttribute("aria-label")==="Vault Control Center Home"&&toggle.getAttribute("aria-label")==="Show shortcuts"&&toggle.getAttribute("aria-controls")===grid.id,"Missing accessibility names");
  check(header.children.length===2&&header.firstElementChild===row&&!host.querySelector(".fjg-vcca-browser-heading"),"Duplicate toolbar retained");
  for(const [width,height,mobile,font] of [[320,710,true,22],[390,680,true,18],[210,420,true,22],[296,600,false,16],[360,850,false,13]]){
   host.classList.toggle("is-mobile",mobile);Object.assign(host.style,{width:width+"px",height:height+"px",minHeight:"0",maxHeight:height+"px",minWidth:"0",maxWidth:width+"px"});host.style.setProperty("--font-ui-medium",font+"px");await wait(120);
   const r=row.getBoundingClientRect(),heading=title.getBoundingClientRect(),buttons=[...row.querySelectorAll("button")],rects=buttons.map(b=>b.getBoundingClientRect());
   check(buttons.length===5&&buttons.every(b=>b.querySelector("svg")&&b.getAttribute("aria-label")),"All five icon controls required");
   check(rects.every(b=>Math.abs(b.top-rects[0].top)<1&&b.height>=(mobile?44:32)&&b.width>=24),"Buttons not aligned or clipped");
   check(heading.width>=16&&rects[0].left>=heading.right-1&&rects.at(-1).right<=r.right+1,"Title row overflow: "+JSON.stringify({width,heading:heading.width,right:rects.at(-1).right-r.right}));
   check(r.height<=(mobile?46:34)&&header.getBoundingClientRect().height<=(mobile?50:38)&&files().clientHeight>=65,"Space not reclaimed");
   const oldFile=view.activePreviewFile,oldRows=files();
   toggle.click();await wait();check(!grid.hidden&&toggle.getAttribute("aria-expanded")==="true"&&grid.querySelectorAll("button").length===11,"Shortcut toggle broken");
   if(mobile){check(grid.clientHeight>=90&&grid.clientHeight<=92&&getComputedStyle(grid).scrollSnapType==="y mandatory","Mobile snap lost");}
   toggle.click();await wait();check(grid.hidden&&view.activePreviewFile===oldFile&&files()===oldRows,"Collapse reset note or list");
   dims.push({width,height,mobile,header:Math.round(header.getBoundingClientRect().height),files:files().clientHeight,title:Math.round(heading.width),button:Math.round(rects[0].width)});
  }
  host.classList.add("is-mobile");Object.assign(host.style,{width:"320px",maxWidth:"320px",minWidth:"0",height:"710px",maxHeight:"710px"});
  more().click();check(!controls().hidden&&controls().textContent.includes(file.parent.path),"Full path and folder options missing");
  up().click();await until(()=>title.textContent===file.parent.parent.name,"Parent folder action didn't navigate");
  const back=[...controls().querySelectorAll("button")].find(b=>b.textContent.trim()==="Back");check(back&&!back.disabled,"Back unavailable");back.click();check(title.textContent===file.parent.name,"Back failed");
  const pin=[...controls().querySelectorAll("button")].find(b=>b.textContent.trim()==="Pin folder");pin.click();check(more().getAttribute("aria-label").includes("pinned"),"Pin not indicated");
  const follow=[...controls().querySelectorAll("button")].find(b=>b.textContent.trim()==="Follow active note");follow.click();check(more().getAttribute("aria-label").includes("following"),"Follow not indicated");
  fileToggle().click();check(!files()&&row.querySelectorAll("button").length===5,"Hidden files removed header controls");
  more().click();check(!controls().hidden&&!files(),"Folder menu not available with files hidden");
  more().click();fileToggle().click();check(files()&&controls().hidden,"Show files failed");
  toggle.click();await wait();await q.openBrowserFile(file);await until(()=>view.activePreviewFile===file,"Could not navigate");
  check(!grid.hidden&&header.querySelector(".fjg-vcca-shortcut-toggle")===toggle,"Context change replaced controls");
  toggle.click();home.click();await until(()=>view.route==="home"&&!view.activePreviewFile,"Home failed");
  check(grid.hidden&&header.querySelector('[data-global-action="home"]')===home,"Home changed toggle state");
  return JSON.stringify({pass:true,dimensions:dims,home:true,folderNavigation:true,pinFollow:true,hideShow:true,accessibleToggle:true,mobileSnap:true,readingContextPreserved:true});
 }finally{host.classList.toggle("is-mobile",oldMobile);if(oldStyle===null)host.removeAttribute("style");else host.setAttribute("style",oldStyle);if(originallyExpanded===grid.hidden)toggle.click();await view.closePreview({restoreFocus:false});await view.setState(old,{});}
})().catch(e=>"FAIL "+e.stack)
