// Uses actual Obsidian navigation and path resolution without changing the system clipboard.
(async () => {
  const vault = app.vault;
  if (vault.getName() !== "obsidian-books-test") throw Error("Fixture vault only");
  const plugin = app.plugins.getPlugin("vault-control-center");
  await plugin.openDashboard();
  const v = app.workspace.getLeavesOfType("fjg-vault-control-center")[0].view;
  const old = v.getState();
  const source = "QA Copy Path " + Date.now(), child = source + "/Teaching Space ";
  const note = source + "/Source Note.md", targetNote = child + "/Session Plan.md";
  const captured = [];
  const clipboard = navigator.clipboard;
  const previous = Object.getOwnPropertyDescriptor(clipboard, "writeText");
  const wait = () => new Promise(resolve => setTimeout(resolve, 90));
  const assert = (x, m) => { if (!x) throw Error(m); };
  const click = (button, alt = true) => {
    assert(button, "Expected folder row not found");
    button.dispatchEvent(new MouseEvent("click", {bubbles:true, cancelable:true, shiftKey:true, altKey:alt}));
  };
  const q = s => v.rootEl.querySelector(s);
  const button = label => [...v.rootEl.querySelectorAll("button")].find(e => e.textContent.trim() === label);
  try {
    Object.defineProperty(clipboard,"writeText",{configurable:true,value:async s => { captured.push(s); }});
    await vault.createFolder(child);
    await vault.create(note, "# Source");
    await vault.create(targetNote, "# Session plan");
    await v.closePreview({restoreFocus:false});
    await v.refresh();
    const expected = vault.adapter.getFullPath(child);
    assert(expected.startsWith("/") && expected.endsWith("Teaching Space "), "Fixture adapter changed the exact full path");
    v.renderContext().openAllFiles();
    v.renderContext().selectVaultFolder(source);
    const overviewFolder = q(".fjg-vcc-live-subfolder .fjg-vcc-live-folder-toggle");
    click(overviewFolder);
    assert(captured.at(-1) === expected && captured.length === 1 && !q(".fjg-vcc-exit-folder-focus"), "Overview did not copy exactly once without focusing");
    click(overviewFolder, false);
    assert(q(".fjg-vcc-exit-folder-focus") && captured.length === 1, "Shift alone did not focus");
    q(".fjg-vcc-exit-folder-focus").click();
    button("Browse Files").click();
    const childRow = q(".fjg-vcc-folder-chip");
    click(childRow);
    assert(captured.at(-1) === expected && captured.length === 2 && v.allFilesFolderPath === source, "Browse Files navigated or copied a different path");
    childRow.click();
    assert(v.allFilesFolderPath === child, "Ordinary folder click no longer navigates");
    v.renderContext().selectVaultFolder(source);
    plugin.browseFileFolder(v.leaf, note);
    await wait();
    const modal = document.querySelector(".fjg-note-toolbar-modal--navigator");
    const rowFor = path => [...document.querySelectorAll(".fjg-note-toolbar-modal__row")].find(e => e.querySelector(".fjg-note-toolbar-modal__row-path")?.textContent === path);
    assert(modal, "VCC Browse Folder did not open the shared popup");
    const modalRow = rowFor(child);
    click(modalRow);
    assert(captured.at(-1) === expected && captured.length === 3 && modal.isConnected && rowFor(child) && !rowFor(targetNote),
      "Shared VCC popup navigated or failed to copy the same exact path");
    modalRow.click();
    await wait();
    rowFor(targetNote)?.click();
    for(let i=0;i<35 && v.activePreviewFile?.path !== targetNote;i++) await wait();
    assert(v.activePreviewFile?.path === targetNote && !modal.isConnected, "File no longer opens in VCC from the popup");
    return "PASS: exact absolute path with trailing space in Folder Overview, Browse Files and shared VCC popup; plain Shift still focuses; normal navigation and same-pane preview work.";
  } finally {
    if(previous) Object.defineProperty(clipboard,"writeText",previous); else delete clipboard.writeText;
    document.querySelector(".modal-container:has(.fjg-note-toolbar-modal--navigator) .modal-close-button")?.click();
    await v.closePreview({restoreFocus:false});
    const folder = vault.getFolderByPath(source);
    if(folder) await vault.delete(folder, true);
    await v.refresh();
    await v.setState(old,{});
  }
})().catch(e => "FAIL: " + e.stack)
