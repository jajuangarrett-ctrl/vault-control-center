// Isolated native Obsidian test: exact parent, button position and portable names.
(async()=>{
 const vault=app.vault,w=app.workspace;if(vault.getName()!=="obsidian-books-test")throw Error("Fixture only");
 const p=app.plugins.getPlugin("vault-control-center");await p.openDashboard();const leaf=w.getLeavesOfType("fjg-vault-control-center")[0],v=leaf.view,old=v.getState();
 const name="New folder QA "+Date.now(),area="03 Areas/"+name,parent=area+"/Committees",child=parent+"/Planning 2027",other=parent+"/Mobile folder",moved=parent+"/Moved test",renameTarget=parent+"/Renamed test";
 const root=v.rootEl,oldWidth=root.style.width,wasMobile=document.body.classList.contains("is-mobile"),areaRootExisted=!!vault.getFolderByPath("03 Areas");
 const wait=ms=>new Promise(r=>setTimeout(r,ms)),check=(ok,msg)=>{if(!ok)throw Error(msg)},until=async(fn,msg)=>{for(let i=0;i<80;i++){const n=fn();if(n)return n;await wait(70)}throw Error(msg)};
 const modal=()=>[...document.querySelectorAll(".modal")].find(m=>m.querySelector(".modal-title")?.textContent==="New folder");
 const section=path=>[...v.contentRegionEl.querySelectorAll(".fjg-vcc-live-subfolder")].find(e=>e.dataset.folderPath===path);
 const button=(host,label)=>[...host.querySelectorAll("button")].find(e=>e.textContent.trim()===label);
 const open=async(el,path)=>{check(el,"New folder button missing");el.click();const d=await until(modal,"No New folder dialog");check(d.querySelector(".fjg-vcc-new-note-location").textContent.includes("Create in: "+path),"Incorrect parent");return d;};
 const submit=value=>{const d=modal(),input=d.querySelector("input");input.value=value;d.querySelector("form").dispatchEvent(new Event("submit",{bubbles:true,cancelable:true}));};
 const error=async(text)=>until(()=>modal()?.querySelector('[role="alert"]')?.textContent.includes(text),"Expected error: "+text);
 const result=[];
 try{
  if(!areaRootExisted)await vault.createFolder("03 Areas");
  await vault.createFolder(area);await vault.createFolder(parent);await vault.createFolder(parent+"/Misc");await vault.create(parent+"/Committee note.md","# Fixture");
  await v.refresh();v.navigate("areas");v.renderContext().selectArea(area);
  const folderSection=await until(()=>section(parent),"Committees section missing");
  folderSection.querySelector(".fjg-vcc-live-folder-toggle").click();
  const controls=await until(()=>section(parent)?.querySelector(".fjg-vcc-live-folder-tools"),"Folder actions absent");
  const labels=[...controls.querySelectorAll(":scope > button")].slice(0,3).map(b=>b.textContent.trim());
  check(JSON.stringify(labels)===JSON.stringify(["New note","New folder","Talk to Folder"]),"Incorrect button order "+JSON.stringify(labels));result.push("Exact marked-up button order");
  await open(button(controls,"New folder"),parent);
  submit("../wrong");await error("slashes");check(!vault.getFolderByPath(area+"/wrong"),"Traversal created folder");
  submit("misc");await error("already exists");check(vault.getFolderByPath(parent+"/Misc").children.length===0,"Duplicate changed existing folder");
  submit("Planning 2027");await until(()=>!modal()&&vault.getFolderByPath(child),"Folder creation failed");
  await until(()=>section(child),"Created folder not visible immediately");
  check(section(parent).querySelector(".fjg-vcc-live-folder-toggle").getAttribute("aria-expanded")==="true","Collapsed parent after creation");result.push("Desktop nested folder creation + invalid/duplicate rejection");
  root.style.width="390px";document.body.classList.add("is-mobile");await wait(100);
  const parentTools=section(parent).querySelector(".fjg-vcc-live-folder-tools"),mobile=button(parentTools,"New folder");
  check(mobile.getBoundingClientRect().height>=44,"Mobile touch target too small");
  check(parentTools.scrollWidth<=parentTools.clientWidth+1,"Folder toolbar overflows on mobile");
  await open(mobile,parent);submit("Mobile folder");await until(()=>!modal()&&vault.getFolderByPath(other),"Mobile folder failed");result.push("390px mobile creation and wrapping");
  // Focus the same nested section and create a child using its own toolbar.
  const focus=section(parent).querySelector(".fjg-vcc-folder-focus-button");focus.click();await until(()=>v.contentRegionEl.querySelector(".fjg-vcc-focused-folder-title"),"Focus mode failed");
  const focused=await until(()=>v.contentRegionEl.querySelector(".fjg-vcc-live-folder-tools"),"Focused toolbar absent");
  await open(button(focused,"New folder"),parent);submit("Moved test");await until(()=>!modal()&&vault.getFolderByPath(moved),"Focused folder creation failed");result.push("Focused parent preserved");
  // Plain All Files list path uses its own toolbar, not the overview section.
  v.renderContext().openAllFiles();v.renderContext().selectVaultFolder(moved);v.renderContext().browseFolderHomeFiles(moved);
  const toolbar=await until(()=>v.contentRegionEl.querySelector(".fjg-vcc-all-files-location"),"File list toolbar missing");
  await open(button(toolbar,"New folder"),moved);
  await vault.rename(vault.getFolderByPath(moved),renameTarget);submit("Should not exist");await error("moved or removed");check(!vault.getFolderByPath(renameTarget+"/Should not exist"),"Stale parent wrote to renamed location");
  button(modal(),"Cancel").click();check(!modal(),"Cancel failed");
  result.push("Moved parent rejected; Cancel did not create folder");
  return JSON.stringify({pass:true,result,labels});
 }finally{
  if(modal())button(modal(),"Cancel")?.click();root.style.width=oldWidth;document.body.classList.toggle("is-mobile",wasMobile);
  await v.closePreview({restoreFocus:false});const fixture=vault.getFolderByPath(area);if(fixture)await vault.trash(fixture,true);
  if(!areaRootExisted&&vault.getFolderByPath("03 Areas")?.children.length===0)await vault.trash(vault.getFolderByPath("03 Areas"),true);
  await v.refresh();await v.setState(old,{});
 }
})().catch(e=>"FAIL "+e.stack)
