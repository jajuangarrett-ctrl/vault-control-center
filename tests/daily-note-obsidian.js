// Native Obsidian fixture. Exercise configured date, location and template; never live notes.
(async()=>{
  if(app.vault.getName()!=="obsidian-books-test")throw Error("Fixture only");
  const v=app.vault,w=app.workspace,p=app.plugins.getPlugin("vault-control-center");
  const daily=app.internalPlugins.plugins["daily-notes"], original=daily.instance.options;
  const base="QA VCC daily "+Date.now(), tpl=base+"/template.md", date=window.moment().format("MM-DD-YY"), path=base+"/"+date+".md";
  const assert=(ok,m)=>{if(!ok)throw Error(m)}, wait=(ms=100)=>new Promise(r=>setTimeout(r,ms));
  const until=async(fn,m)=>{for(let i=0;i<60;i++){if(fn())return;await wait()}throw Error(m)};
  await p.openDashboard();
  const view=w.getLeavesOfType("fjg-vault-control-center")[0].view,old=view.getState();
  const root=()=>view.rootEl, header=()=>root().querySelector(".fjg-vcc-daily-note-button"), home=()=>[...root().querySelectorAll(".fjg-vcc-capture-action")].find(e=>e.getAttribute("aria-label")==="Open today’s daily note");
  const markdownLeaves=()=>w.getLeavesOfType("markdown").filter(l=>!l.containerEl.closest(".fjg-vcc-preview-native-editor")).map(l=>l.id).sort().join(",");
  const oldStyles=root().getAttribute("style"), oldMobile=document.body.classList.contains("is-mobile");
  try{
    await v.createFolder(base); await v.create(tpl,"# {{title}}\n\nNative template test");
    daily.instance.options={...original,folder:base,format:"MM-DD-YY",template:tpl};
    await view.goHome(); await until(home,"Home daily note absent");
    assert(header(),"Global header Today button absent");
    const before=markdownLeaves();
    home().click();
    await until(()=>view.activePreviewFile?.path===path&&view.nativeMarkdownEditor.isEditing(path),"Daily note did not open in VCC editor");
    assert((await v.cachedRead(v.getFileByPath(path))).includes("Native template test"),"Native template not applied");
    assert(markdownLeaves()===before,"New visible Markdown tab opened");
    const first=v.getFileByPath(path);
    await view.closePreview({restoreFocus:false}); header().click();
    await until(()=>view.activePreviewFile===first&&view.nativeMarkdownEditor.isEditing(path),"Header did not reopen same note");
    assert(v.getFolderByPath(base).children.length===2,"Duplicate daily note");
    await view.closePreview({restoreFocus:false});
    await view.goHome();
    document.body.classList.add("is-mobile");root().style.width="320px";root().style.maxWidth="320px";await wait();
    assert(home().getBoundingClientRect().height>=44,"Mobile daily note card not tappable");
    const grid=home().parentElement;assert(grid.scrollWidth<=grid.clientWidth+1,"Mobile cards overflow");
    home().click();await until(()=>view.activePreviewFile===first&&view.nativeMarkdownEditor.isEditing(path),"Mobile daily note button failed");
    return JSON.stringify({pass:true,configuredDateFolder:true,nativeTemplate:true,home:true,header:true,reusedExisting:true,noExtraTab:true,editMode:true,mobile320:true});
  }finally{
    daily.instance.options=original;
    document.body.classList.toggle("is-mobile",oldMobile);
    if(oldStyles===null)root().removeAttribute("style");else root().setAttribute("style",oldStyles);
    await view.closePreview({restoreFocus:false});await view.setState(old,{});
    const folder=v.getFolderByPath(base);if(folder)await v.trash(folder,true);
    await view.refresh();
  }
})().catch(e=>"FAIL "+e.stack)
