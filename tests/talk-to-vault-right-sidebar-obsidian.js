// Native Obsidian acceptance check with fixture notes and simulated results.
// Does not send API requests or start a microphone.
(async()=>{
  if(app.vault.getName()!=="obsidian-books-test") throw Error("Synthetic fixture only");
  const w=app.workspace, duo=app.plugins.getPlugin("fjg-file-focus-duo"), vcc=app.plugins.getPlugin("vault-control-center");
  const type="fjg-file-focus-duo-vault-voice-sidebar", rootType="fjg-file-focus-duo-vault-voice";
  const assert=(ok,msg)=>{if(!ok) throw Error(msg)};
  const wait=(ms=200)=>new Promise(r=>setTimeout(r,ms));
  const mobile=document.body.classList.contains('is-mobile');
  const leaves=()=>w.getLeavesOfType(type);
  const oldKey=duo.resolveVoiceApiKey; let keyCalls=0;
  duo.resolveVoiceApiKey=async()=>{keyCalls++; throw Error("No live requests in test")};
  const folder="QA Sidebar Chat "+Date.now(), original=folder+"/Original.md", target=folder+"/Evidence.md";
  let view, dashboard, oldState, leaf, panel;
  try {
    assert(leaves().length===1,"Native sidebar not registered at startup");
    await app.vault.createFolder(folder); await app.vault.create(original,"# Original synthetic note"); await app.vault.create(target,"# Exact synthetic evidence");
    await vcc.openDashboard(); dashboard=w.getLeavesOfType("fjg-vault-control-center")[0]; view=dashboard.view; oldState=view.getState();
    assert(await vcc.companionBridge.preview(dashboard, app.vault.getFileByPath(original)), "Could not open fixture VCC preview");
    await vcc.openTalkToVaultSidebar(); await wait();
    leaf=leaves()[0]; assert(leaf.getRoot()===w.rightSplit,"Chat not in native right sidebar");
    assert(w.getLeavesOfType(rootType).length===0,"Right chat created a central split");
    const pane=leaf.view.contentEl; panel=leaf.view.panel;
    assert(pane.querySelector("h2")?.textContent==="Talk to Vault", "Missing sidebar title");
    assert(pane.querySelector('[aria-label="Talk to Vault mode"] [aria-pressed="true"]')?.textContent==="Answer with sources","Did not default to read-only answers");
    const composer=pane.querySelector('form'), input=composer.querySelector('textarea');
    assert(!composer.hidden,"Typing composer is hidden");
    assert(pane.querySelector('.fjg-vault-sidebar-context')?.textContent.includes(original),"VCC preview context not supplied");
    input.value="Draft remains after hiding the drawer";
    const fakeSession={active:true,selectedNote(){},dispose(){},end(){},currentNote(){}};
    panel.session=fakeSession;
    panel.addAnswer({status:"supported",answer:"Synthetic answer quoted from fixture",sources:[{path:target,offset:0,quote:"Exact synthetic evidence"}]});
    panel.showResults({matches:[{path:target,excerpt:"Exact synthetic evidence"}],total_matches:1,coverage:"1 synthetic file",next_offset:null}, {query:"evidence",folder:"",mode:"contents",offset:0},fakeSession,{execute:async()=>{}});
    assert(pane.querySelector(".fjg-vault-answer-card")?.textContent.includes("Synthetic answer"),"Answer not in sidebar");
    assert(pane.querySelector(".fjg-vault-live-inline-results")?.textContent.includes("Evidence.md"),"Matches not in sidebar");
    assert(!document.querySelector(".fjg-vault-search-modal"),"Results opened modal");
    assert(view.activePreviewFile?.path===original,"Results opened a note automatically");
    if(mobile){
      const selector=w.rightSplit.containerEl.querySelector(".workspace-drawer-tab-select");
      assert(selector?.textContent.includes("Talk to Vault"),"Native right drawer selector did not show chat");
      w.rightSplit.collapse(); await wait();
      await duo.openVaultVoiceSidebar(); await wait();
      assert(leaves()[0]===leaf && leaf.view.panel===panel,"Drawer hide/show replaced chat");
      assert(selector.textContent.includes("Talk to Vault"),"Native drawer selector lost chat");
    } else {
      w.rightSplit.collapse(); await wait(); await duo.openVaultVoiceSidebar(); await wait();
      assert(leaves()[0]===leaf && leaf.view.panel===panel,"Desktop collapse replaced chat");
    }
    assert(input.value==="Draft remains after hiding the drawer","Draft was lost");
    assert(pane.querySelector(".fjg-vault-answer-card"),"Answer was lost");
    pane.querySelector('.fjg-vault-answer-sources button').click(); await wait(650);
    assert(view.activePreviewFile?.path===target,"Citation failed to preview inside VCC");
    assert(leaves()[0]===leaf && pane.querySelector(".fjg-vault-answer-card"),"Citation discarded sidebar history");
    await duo.openVaultVoiceSidebar(); await wait(); assert(leaves().length===1,"Duplicate native chat");
    assert(keyCalls===0,"Opening sidebar or preview requested an API key");
    // Separate original launch still uses its current root split (desktop) or modal (mobile).
    vcc.openTalkToVault(dashboard); await wait(450);
    assert(mobile?!!duo.vaultVoiceModal:w.getLeavesOfType(rootType).length===1,"Original Talk to Vault no longer opens");
    assert(leaves()[0]===leaf && pane.querySelector(".fjg-vault-answer-card"),"Original launch replaced sidebar");
    assert(keyCalls===0,"Opening original chat requested API key");
    return "PASS "+(mobile?"mobile":"desktop")+": native right sidebar, default Answer mode, visible composer, VCC context, inline answer and search, hide/show retains draft/history, citation previews in VCC, original entry unchanged, no API or microphone start";
  } finally {
    duo.vaultVoiceModal?.shutdown(); duo.desktopVoiceLeaf?.view.shutdown(); panel?.close(true); leaf?.detach();
    duo.resolveVoiceApiKey=oldKey;
    if(view){await view.closePreview({restoreFocus:false});await wait(500);const f=app.vault.getFolderByPath(folder);if(f) await app.vault.delete(f,true);await view.refresh();await view.setState(oldState,{});}
    await duo.openVaultVoiceSidebar(false);
  }
})().catch(e=>"FAIL "+e.stack)
