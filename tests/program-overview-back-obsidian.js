// Run through Obsidian eval in the fixture vault, not the live vault.
(async () => {
  const vault = app.vault;
  if (vault.getName() !== "obsidian-books-test") throw Error("Fixture vault required");
  const plugin = app.plugins.getPlugin("vault-control-center");
  await plugin.openDashboard();
  const v = app.workspace.getLeavesOfType("fjg-vault-control-center")[0].view;
  const oldState = v.getState();
  const oldWidth = v.rootEl.style.width;
  const oldMobile = document.body.classList.contains("is-mobile");
  const path = "02 Programs/Basic-Needs";
  if (vault.getAbstractFileByPath(path)) throw Error("Use a fresh fixture folder");
  const doc = path + "/Basic-Needs.md", first = path + "/First.md", second = path + "/Second.md";
  const budget = path + "/Budgets and Funding";
  const must = (value, message) => { if (!value) throw Error(message); };
  const until = async (check, message) => {
    for (let n = 0; n < 50; n++) {
      if (check()) return;
      await new Promise(done => setTimeout(done, 100));
    }
    throw Error(message);
  };
  const q = selector => v.rootEl.querySelector(selector);
  const button = (selector, label) => [...v.rootEl.querySelectorAll(selector)].find(x => x.textContent.trim() === label);
  const openOverview = () => button(".fjg-vcc-home-link strong", "Program Overview").closest("button").click();
  const back = () => q(".fjg-vcc-preview-back").click();
  const inPreview = p => v.markdownPreview?.path === p && q(".fjg-vcc-preview-markdown");
  try {
    await vault.createFolder(path);
    await vault.createFolder(budget);
    await vault.create(budget + "/Source.md", "# Budget source");
    await vault.create(budget + "/_dashboard.json", "{}");
    await vault.create(budget + "/_dashboard.base", "views: []");
    await vault.create(doc, "---\nid: fixture\n---\n\n# Basic Needs · Program Overview\n\n" + "Filler for scrolling.\n\n".repeat(80) + "[[" + first + "|First link]]\n");
    await vault.create(first, "# First\n\n[[" + second + "|Second link]]");
    await vault.create(second, "# Second");
    const home = await vault.create(path + "/Folder Home.md", "---\nvcc-folder-home: true\n---\n\n# Basic Needs · Program Overview\n\n## Start here\n- [[" + doc + "|Program Overview]]\n\n## Work areas\n- [[" + budget + "|Budgets and Funding]]\n");
    await until(() => vault.getFileByPath(home.path) && app.metadataCache.getFileCache(home), "Fixture was not indexed");
    await v.closePreview({ restoreFocus: false });
    await v.refresh();
    v.renderContext().openAllFiles();
    v.renderContext().selectVaultFolder(path);
    v.rootEl.style.width = "390px";
    document.body.classList.add("is-mobile");
    v.updatePreviewLayoutMode();
    await until(() => button(".fjg-vcc-home-link strong", "Program Overview"), "No home opening link");
    openOverview();
    await until(() => inPreview(doc) && q(".fjg-vcc-preview-body a.internal-link"), "Overview not opened");
    must(!q(".fjg-vcc-preview-body").textContent.includes("id: fixture"), "Frontmatter leaked into preview");
    const b = q(".fjg-vcc-preview-back");
    must(getComputedStyle(b.lastElementChild).display !== "none" && b.getBoundingClientRect().height >= 44, "Mobile Back is not visible or touch-sized: " + getComputedStyle(b.lastElementChild).display + " " + b.getBoundingClientRect().height + " " + getComputedStyle(b).getPropertyValue("min-height"));
    must(b.closest("header").scrollWidth <= b.closest("header").clientWidth + 1, "Mobile preview toolbar overflow");
    const body = q(".fjg-vcc-preview-body");
    body.scrollTop = 450;
    const previousTop = body.scrollTop;
    must(previousTop > 0, "Fixture preview is not scrollable");
    body.querySelector("a.internal-link").click();
    await until(() => inPreview(first) && q(".fjg-vcc-preview-body a.internal-link"), "First link did not open");
    q(".fjg-vcc-preview-body a.internal-link").click();
    await until(() => inPreview(second), "Second link did not open");
    back();
    await until(() => inPreview(first), "Back did not reopen first link");
    back();
    await until(() => inPreview(doc) && q(".fjg-vcc-preview-body").scrollTop === previousTop, "Back did not reopen the full link list at the prior position");
    back();
    await until(() => !v.activePreviewFile && button(".fjg-vcc-home-link strong", "Budgets and Funding"), "Back did not return to the program home");
    button(".fjg-vcc-home-link strong", "Budgets and Funding").closest("button").click();
    must(v.allFilesFolderPath === budget, "Folder shortcut did not select its folder");
    v.renderContext().browseFolderHomeFiles(budget);
    must(q(".fjg-vcc-all-files").textContent.includes("Source"), "Folder shortcut did not open the standard file list");
    must(!q(".fjg-vcc-all-files").textContent.includes("_dashboard"), "Generated dashboard metadata visible");
    q(".fjg-vcc-all-files .fjg-vcc-folder-up").click();
    button(".fjg-vcc-all-files-location button", "Folder Home").click();
    await until(() => button(".fjg-vcc-home-link strong", "Program Overview"), "Up did not return to the program home");
    return "PASS: Markdown overview, visible 44px Back at 390px, two linked notes, scroll restored, Back to home, native budget listing without metadata, and Up to home.";
  } finally {
    v.rootEl.style.width = oldWidth;
    document.body.classList.toggle("is-mobile", oldMobile);
    await v.closePreview({ restoreFocus: false });
    if (vault.getFolderByPath(path)) await vault.delete(vault.getFolderByPath(path), true);
    await v.refresh();
    await v.setState(oldState, {});
  }
})()
