// Real Obsidian UI with synthetic files. Do not start an OpenAI session.
(async () => {
  const vault = app.vault;
  if (vault.getName() !== "obsidian-books-test") throw Error("Fixture vault only");
  const vcc = app.plugins.getPlugin("vault-control-center");
  const duo = app.plugins.getPlugin("fjg-file-focus-duo");
  if (!vcc || !duo) throw Error("Both fixture plugins must be enabled");
  await vcc.openDashboard();
  const dashboard = app.workspace.getLeavesOfType("fjg-vault-control-center")[0];
  const v = dashboard.view, oldState = v.getState();
  const name = "QA Folder Chat " + Date.now();
  const left = name + "/Left", right = name + "/Right", doc = left + "/Evidence.md";
  const oldKey = duo.resolveVoiceApiKey;
  let keyCalls = 0;
  duo.resolveVoiceApiKey = async () => { keyCalls++; throw Error("No live requests in this test"); };
  const must = (ok, msg) => { if (!ok) throw Error(msg); };
  const until = async (check, msg) => {
    for (let n = 0; n < 60; n++) {
      if (check()) return;
      await new Promise(done => setTimeout(done, 100));
    }
    throw Error(msg);
  };
  const button = text => [...v.rootEl.querySelectorAll(".fjg-vcc-home-actions button")].find(b => b.textContent.trim() === text);
  const voice = () => duo.desktopVoiceLeaf?.view;
  const scope = () => voice()?.contentEl.querySelector("p.fjg-vault-live-caption")?.textContent;
  try {
    for (const folder of [name,left,right]) await vault.createFolder(folder);
    await vault.create(doc, "# Synthetic evidence");
    await vault.create(right + "/Outside.md", "# Synthetic outside");
    await v.refresh();
    v.renderContext().openAllFiles();
    v.renderContext().selectVaultFolder(left);
    must(button("Talk to Folder") && !button("Refresh Summary"), "Talk to Folder was not present");
    button("Talk to Folder").click();
    await until(() => scope()?.includes(left), "Wrong or missing Talk to Folder scope");
    const view = voice();
    must(view.contentEl.querySelector("h2")?.textContent === "Talk to Folder", "Wrong chat title");
    must(duo.desktopVoiceLeaf.containerEl.getBoundingClientRect().left < dashboard.containerEl.getBoundingClientRect().left, "Chat not to the left of VCC");
    must([...view.contentEl.querySelectorAll("button")].some(b => b.textContent === "Answer with sources"), "Existing chat controls missing");
    const contextual = view.selection;
    must(!contextual.allowSource(right + "/Outside.md"), "Outside file passed the host check");
    must(await contextual.previewResult(doc), "Source did not preview inside VCC");
    must(v.activePreviewFile?.path === doc, "File opened outside VCC");
    await v.closePreview({restoreFocus:false});
    v.renderContext().selectVaultFolder(right);
    button("Talk to Folder").click();
    await until(() => scope()?.includes(right), "Old folder scope survived a switch");
    must(voice() === view && !contextual.allowSource(right + "/Outside.md"), "Scope switch widened an existing conversation");
    vcc.openTalkToVault(dashboard);
    await until(() => voice()?.contentEl.querySelector("h2")?.textContent === "Talk to your vault", "Normal chat did not return");
    must(keyCalls === 0, "Opening the panel requested the API key");
    return "PASS: VCC button, left-side chat, exact and isolated folder scope, source preview in VCC, switching to a different folder and back to vault, no OpenAI calls.";
  } finally {
    voice()?.shutdown();
    duo.resolveVoiceApiKey = oldKey;
    await v.closePreview({restoreFocus:false});
    // Let Duo finish its fixture-only note property hooks before removing the files.
    await new Promise(resolve => setTimeout(resolve, 700));
    const entry=vault.getFolderByPath(name);
    if(entry) await vault.delete(entry, true);
    await v.refresh();
    await v.setState(oldState, {});
  }
})()
