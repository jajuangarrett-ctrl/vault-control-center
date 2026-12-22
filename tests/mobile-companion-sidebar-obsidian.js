(async()=>{
  if(app.vault.getName()!=="obsidian-books-test")throw Error("Fixture only");
  if(!document.body.classList.contains("is-mobile"))throw Error("Mobile emulation required");
  const w=app.workspace, q=app.plugins.getPlugin("fjg-vault-center-companion");
  const type="fjg-vcc-companion-actions", label="Vault Center Quick Actions";
  const assert=(ok,msg)=>{if(!ok)throw Error(msg)}, wait=(ms=300)=>new Promise(r=>setTimeout(r,ms));
  const leaves=()=>w.getLeavesOfType(type), selector=()=>w.leftSplit.containerEl.querySelector(".workspace-drawer-tab-select");
  let plain;
  try{
    assert(leaves().length===1,"Companion must attach automatically on startup");
    const leaf=leaves()[0];
    assert(leaf.parent===w.leftSplit,"Companion not in native left mobile drawer");
    const actions=()=>leaf.view.contentEl.querySelectorAll("[data-global-action]");
    await q.openActions();await wait();
    assert(selector()?.textContent===label,"Launcher did not select Companion");
    assert(!document.querySelector(".fjg-vcca-quick-sheet"),"Launcher opened disposable modal");
    assert(actions().length===11,"Missing persistent shortcuts");
    const first=actions()[0];
    assert([...actions()].every(b=>b.getBoundingClientRect().height>=40),"Mobile shortcut touch targets too small");
    plain=w.getLeaf("tab");await plain.openFile(app.vault.getFileByPath("QA Mobile Quick Actions/Target /Reading.md"));
    w.setActiveLeaf(plain,{focus:true});await wait();
    assert(leaves()[0]===leaf && actions()[0]===first,"Opening a note discarded sidebar/toolbars");
    await w.revealLeaf(w.getLeavesOfType("fjg-file-focus-duo-view")[0]);await wait();
    selector().click();await wait();
    const option=[...document.querySelectorAll(".workspace-tab-header-inner-title")].find(el=>el.textContent===label && el.closest(".workspace-tab-header") && !el.closest(".workspace-drawer-tab-select"));
    assert(option,"Not listed alongside File Focus Duo");
    option.closest(".workspace-tab-header").click();await wait();
    assert(selector().textContent===label,"Native menu item did not select Companion");
    assert(actions()[0]===first,"Toolbar did not persist through switch");
    assert(plain.view.file?.name==="Reading.md","Unrelated note replaced");
    await q.openActions();await wait();
    assert(leaves().length===1,"Duplicate companion");
    return "PASS native sidebar registration, command, note switch, dropdown entry, persistent buttons, no duplicate";
  }finally{plain?.detach();}
})().catch(e=>"FAIL "+e.stack)
