// Run through Obsidian eval in the fixture vault, never against live notes.
(async () => {
  const vault = app.vault;
  if (vault.getName() !== "obsidian-books-test") throw Error("Fixture vault required");
  const plugin = app.plugins.getPlugin("vault-control-center");
  await plugin.openDashboard();
  const view = app.workspace.getLeavesOfType("fjg-vault-control-center")[0].view;
  const state = view.getState();
  const root = view.rootEl;
  const oldWidth = root.style.width;
  const hadMobile = document.body.classList.contains("is-mobile");
  const oldRail = view.folderRailCollapsed;
  const must = (condition, message) => { if (!condition) throw Error(message); };
  const until = async (check, message) => {
    for (let i = 0; i < 35; i++) {
      if (check()) return;
      await new Promise(done => setTimeout(done, 100));
    }
    throw Error(message);
  };
  const name = "QA New Note " + Date.now();
  const areaRoot = plugin.settings.areasFolder;
  const areaRootExisted = Boolean(vault.getFolderByPath(areaRoot));
  const area = areaRoot + "/" + name;
  const folder = area + "/Files";
  const target = folder + "/Working notes.md";
  const dialog = () => document.querySelector(".fjg-vcc-new-note-form");
  const button = () => root.querySelector(".fjg-vcc-folder-new-note");
  const open = async () => {
    must(button()?.getClientRects().length, "New note control is not visible");
    button().click();
    await until(dialog, "New note dialog did not open");
  };
  const submit = input => {
    const form = dialog();
    form.querySelector("input").value = input;
    form.querySelector("button[type=submit]").click();
  };
  try {
    if (!areaRootExisted) await vault.createFolder(areaRoot);
    await vault.createFolder(area);
    await vault.createFolder(folder);
    await view.closePreview({ restoreFocus: false });
    await view.refresh();
    view.navigate("areas");
    view.renderContext().selectArea(area);
    view.renderContext().browseFolderHomeFiles(area);
    const child = [...root.querySelectorAll(".fjg-vcc-folder-chip")].find(e => e.getAttribute("aria-label").startsWith("Open folder Files,"));
    must(child, "Nested folder not listed");
    child.click();
    view.renderContext().browseFolderHomeFiles(folder);
    await open();
    must(dialog().querySelector(".fjg-vcc-new-note-location").textContent.includes(folder), "Wrong save location");
    submit("../escape");
    await until(() => dialog()?.querySelector('[role="alert"]').textContent.includes("slashes"), "Unsafe filename not rejected");
    must(vault.getFolderByPath(folder).children.length === 0, "Invalid name created a file");
    submit("Working notes.MD");
    await until(() => root.querySelector(".fjg-vcc-preview-native-editor .cm-content") && view.activePreviewFile?.path === target, "Note not editable inside VCC");
    const note = vault.getFileByPath(target);
    const editor = view.nativeMarkdownEditor.currentView.editor;
    editor.setValue("Saved inside Vault Control Center");
    await until(() => view.nativeMarkdownEditor.isEditing(target), "The editor did not mount");
    await view.closePreview({ restoreFocus: false });
    must(await vault.read(note) === "Saved inside Vault Control Center", "Editing did not save to the actual Markdown file");
    await until(() => root.querySelector(".fjg-vcc-folder-contents")?.textContent.includes("Working notes"), "New note did not appear in folder list");
    await open();
    submit("working notes.md");
    await until(() => dialog()?.querySelector('[role="alert"]').textContent.includes("already exists"), "Duplicate not rejected");
    dialog().querySelector("button[type=button]").click();
    must(vault.getFolderByPath(folder).children.length === 1 && (await vault.read(note)).startsWith("Saved"), "Duplicate changed the note");
    view.renderContext().openAllFiles();
    view.renderContext().selectVaultFolder(folder);
    view.renderContext().browseFolderHomeFiles(folder);
    root.style.width = "390px";
    document.body.classList.add("is-mobile");
    view.renderContent();
    must(button().getBoundingClientRect().height >= 44, "Mobile tap target too small");
    const bar = button().closest(".fjg-vcc-folder-toolbar");
    must(bar.scrollWidth <= bar.clientWidth + 1, "New action overflows narrow toolbar");
    await open();
    dialog().querySelector("button[type=button]").click();
    must(!dialog() && vault.getFolderByPath(folder).children.length === 1, "Cancel created a file");
    return "PASS: nested folder, in-dashboard editing and persistence, invalid and duplicate names, All Files action and 390px layout, cancel.";
  } finally {
    if (dialog()) dialog().querySelector("button[type=button]").click();
    root.style.width = oldWidth;
    document.body.classList.toggle("is-mobile", hadMobile);
    view.folderRailCollapsed = oldRail;
    await view.closePreview({ restoreFocus: false });
    const fixture = vault.getFolderByPath(area);
    if (fixture) await vault.delete(fixture, true);
    if (!areaRootExisted && vault.getFolderByPath(areaRoot)?.children.length === 0) await vault.adapter.rmdir(areaRoot, false);
    await view.refresh();
    await view.setState(state, {});
  }
})()
