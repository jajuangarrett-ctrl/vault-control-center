// Exercise Obsidian's real DOM and vault in the isolated fixture vault only.
(async () => {
  const vault = app.vault;
  if (vault.getName() !== "obsidian-books-test") throw Error("Fixture vault required");
  const p = app.plugins.getPlugin("vault-control-center");
  await p.openDashboard();
  const v = app.workspace.getLeavesOfType("fjg-vault-control-center")[0].view;
  const oldState = v.getState(), oldWidth = v.rootEl.style.width, oldPrograms = p.settings.programsFolder;
  const oldMobile = document.body.classList.contains("is-mobile");
  const oldHostHeight = v.contentEl.style.height;
  const root = "02 Programs/Basic-Needs", other = "02 Programs/CalWORKs";
  const folder = root + "/Budgets", nested = folder + "/Prior year";
  const guide = root + "/Basic-Needs.md", home = root + "/Folder Home.md";
  const file = nested + "/Budget note.md", fresh = nested + "/New note.md", moved = folder + "/Renamed note.md";
  if ([root, other].some(path => vault.getAbstractFileByPath(path))) throw Error("Fixture roots already exist");
  const must = (ok, msg) => { if (!ok) throw Error(msg); };
  const until = async (check, msg) => {
    for (let i = 0; i < 70; i++) {
      if (check()) return;
      await new Promise(done => setTimeout(done, 100));
    }
    throw Error(msg);
  };
  const q = s => v.rootEl.querySelector(s);
  const button = text => [...v.rootEl.querySelectorAll(".fjg-vcc-live-overview button")].find(b => b.textContent.trim() === text);
  const row = path => [...v.rootEl.querySelectorAll(".fjg-vcc-live-tree [data-file-path]")].find(el => el.dataset.filePath === path);
  const live = ".fjg-vcc-live-overview";
  try {
    p.settings.programsFolder = "02 Programs";
    for (const dir of [root, folder, nested, other]) await vault.createFolder(dir);
    await vault.create(file, "# Budget note");
    for(let i=0; i<18; i++) await vault.create(nested + "/Fixture " + i + ".md", "# Fixture");
    await vault.create(guide, "# Start Here");
    await vault.create(root + "/Root file.md", "# Top-level file");
    await vault.create(root + "/_dashboard.json", "{}");
    v.liveSections.delete(root);
    v.liveSections.delete(other);
    const marker = "---\nvcc-folder-home: true\nvcc-folder-layout: live\n---\n\n## Start here\n";
    const a = await vault.create(home, marker + "- [[" + guide + "|Start Here]]\n");
    const c = await vault.create(other + "/Folder Home.md", marker);
    await until(() => [a, c].every(f => app.metadataCache.getFileCache(f)?.frontmatter?.["vcc-folder-layout"] === "live"), "Metadata not indexed");
    await v.closePreview({restoreFocus:false});
    await v.refresh();
    v.navigate("programs");
    v.renderContext().selectProgram(root);
    v.rootEl.style.width = "390px";
    v.contentEl.style.height = "480px";
    document.body.classList.add("is-mobile");
    await until(() => !button("Start Here")?.disabled && q(live), "Program Overview was not rendered");
    must([...v.rootEl.querySelectorAll(".fjg-vcc-live-folder-toggle")].every(b => b.getAttribute("aria-expanded")==="false" && b.getBoundingClientRect().height>=44), "Sections are not collapsed or touch-sized");
    button("Files at the top level").click();
    must(row(root + "/Root file.md") && !row(home) && !row(root + "/_dashboard.json"), "Top-level files or metadata filtering wrong");
    button("Budgets").click();
    button("Prior year").click();
    must(row(file), "The nested file was not listed");
    const tree = q(".fjg-vcc-live-tree");
    must(tree.clientWidth + 1 >= tree.scrollWidth, "The tree overflows on a narrow screen");
    v.contentEl.scrollTop = 311;
    const top = v.contentEl.scrollTop;
    must(top > 0, "Fixture did not create a scrollable overview");
    row(file).click();
    await until(() => v.markdownPreview?.path===file, "The document did not open in the dashboard");
    q(".fjg-vcc-preview-back").click();
    await until(() => !v.activePreviewFile && row(file) && button("Prior year")?.getAttribute("aria-expanded")==="true", "Back did not preserve sections");
    await until(() => v.contentEl.scrollTop === top, "Back did not restore the overview scroll position");
    const newFile = await vault.create(fresh, "# New");
    await until(() => row(fresh), "New file did not appear after a vault event");
    await vault.rename(newFile, moved);
    await until(() => row(moved) && !row(fresh), "Renamed file did not move to its new section");
    button("Start Here").click();
    await until(() => v.markdownPreview?.path===guide, "Start Here did not open the original Markdown guide");
    await v.closePreview({restoreFocus:false});
    button("Browse Files").click();
    must(!q(live), "Browse Files did not show the standard folder browser");
    v.renderContext().selectProgram(other);
    must(q(live), "CalWORKs did not opt into the live overview");
    v.renderContext().selectProgram("02 Programs/QA Ordinary Folder");
    must(q(live) && !button("Refresh Summary"), "An ordinary folder did not get the live layout, or gained an AI action");
    v.renderContext().openAllFiles();
    must(q(live) && button("Files at the top level"), "Vault root did not get the live layout");
    button("Browse Files").click();
    must(!q(live), "Vault root did not switch to the standard browser");
    v.renderContext().selectVaultFolder(root);
    must(!q(live), "Traditional browsing was not retained while drilling down");
    const toggle = [...v.rootEl.querySelectorAll(".fjg-vcc-all-files-location button")].find(b => b.textContent.trim() === "Program Overview");
    must(toggle, "No way back from traditional browsing");
    toggle.click();
    must(q(live), "Could not restore overview");
    return "PASS: global scope, top-level and nested files, metadata hiding, 390px targets, Back retaining expanded folders, live create/move, Start Here and Browse Files.";
  } finally {
    p.settings.programsFolder = oldPrograms;
    document.body.classList.toggle("is-mobile", oldMobile);
    v.rootEl.style.width = oldWidth;
    v.contentEl.style.height = oldHostHeight;
    await v.closePreview({restoreFocus:false});
    for (const path of [root, other]) {
      const entry=vault.getFolderByPath(path);
      if(entry) await vault.delete(entry, true);
    }
    await v.refresh();
    await v.setState(oldState, {});
  }
})()
