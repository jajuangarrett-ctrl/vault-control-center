// Use the real Obsidian layout and synthetic notes in the fixture vault.
(async () => {
  const vault = app.vault;
  if (vault.getName() !== "obsidian-books-test") throw Error("Fixture vault only");
  const plugin = app.plugins.getPlugin("vault-control-center");
  await plugin.openDashboard();
  const v = app.workspace.getLeavesOfType("fjg-vault-control-center")[0].view;
  const old = v.getState();
  const oldWidth = v.rootEl.style.width, oldHeight = v.contentEl.style.height;
  const fixture = "Synthetic split scroll " + Date.now();
  const path = fixture + "/Long note.md";
  const check = (good, message) => { if (!good) throw Error(message); };
  const frame = () => new Promise(resolve => setTimeout(resolve, 80));
  try {
    await v.closePreview({restoreFocus:false});
    await vault.createFolder(fixture);
    for (let i = 0; i < 25; i++) await vault.createFolder(fixture + "/Folder " + i);
    await vault.create(path, "# Scroll fixture\n\n" + "This is a fairly long synthetic note.\n\n".repeat(125));
    v.rootEl.style.width = "920px";
    v.contentEl.style.height = "650px";
    await v.refresh();
    v.renderContext().openAllFiles();
    v.renderContext().selectVaultFolder(fixture);
    await frame();
    v.contentEl.scrollTop = 155;
    const originalTop = v.contentEl.scrollTop;
    check(originalTop > 0, "No initial scroll: " + JSON.stringify({host:[v.contentEl.clientHeight,v.contentEl.scrollHeight],left:[v.contentRegionEl.clientHeight,v.contentRegionEl.scrollHeight],route:v.route,width:v.rootEl.getBoundingClientRect().width,rows:v.rootEl.querySelectorAll(".fjg-vcc-live-section").length,selected:v.allFilesFolderPath}));
    await v.openPreview(path, {focus:false});
    await frame();
    const left = v.contentRegionEl, pane = v.previewPaneEl;
    const right = pane.querySelector(".fjg-vcc-preview-body");
    const header = pane.querySelector(".fjg-vcc-preview-header");
    const headerTop = header.getBoundingClientRect().top;
    check(v.rootEl.dataset.previewMode === "split", "Not in wide split mode");
    check(v.contentEl.classList.contains("fjg-vcc-mobile-split"), "Mobile split class missing");
    check(getComputedStyle(pane).position !== "sticky", "The preview is still sticky");
    check(left.scrollTop === originalTop && v.contentEl.scrollTop === 0, "Folder position was not transferred to the list");
    left.scrollTop = originalTop + 250;
    await frame();
    check(left.scrollTop > originalTop && right.scrollTop === 0 && header.getBoundingClientRect().top === headerTop, "Folder scrolling moved the note");
    const leftTop = left.scrollTop;
    right.scrollTop = 310;
    await frame();
    check(right.scrollTop >= 300 && left.scrollTop === leftTop && v.contentEl.scrollTop === 0, "Note scrolling moved the folder list");
    await v.closePreview();
    check(!v.contentEl.classList.contains("fjg-vcc-mobile-split") && v.contentEl.scrollTop === originalTop, "Back did not restore folder browser");
    v.rootEl.style.width = "390px";
    await v.openPreview(path, {focus:false});
    await frame();
    check(v.rootEl.dataset.previewMode === "overlay" && !v.contentEl.classList.contains("fjg-vcc-mobile-split"), "Narrow preview changed");
    check(left.hasAttribute("inert"), "Narrow preview no longer isolates the browser");
    return "PASS: independent wide mobile scrolling, pinned preview header, restored Back position, and unchanged narrow overlay.";
  } finally {
    await v.closePreview({restoreFocus:false});
    v.rootEl.style.width = oldWidth;
    v.contentEl.style.height = oldHeight;
    const folder = vault.getFolderByPath(fixture);
    if (folder) await vault.delete(folder, true);
    await v.refresh();
    await v.setState(old, {});
  }
})().catch(error => "FAIL: " + (error.stack || error.message || error))
