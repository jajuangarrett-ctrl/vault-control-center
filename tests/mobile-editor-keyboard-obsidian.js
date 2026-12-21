// Run in an Obsidian fixture vault with mobile emulation enabled.
(async () => {
  const vault = app.vault;
  if (vault.getName() !== "obsidian-books-test") throw Error("Fixture vault only");
  const plugin = app.plugins.getPlugin("vault-control-center");
  if (!plugin) throw Error("Vault Control Center is not enabled");
  const path = "VCC synthetic keyboard test " + Date.now() + ".md";
  await plugin.openDashboard();
  const view = app.workspace.getLeavesOfType("fjg-vault-control-center")[0].view;
  const previousState = view.getState();
  const assert = (ok, label) => { if (!ok) throw Error(label); };
  const query = (selector) => view.contentEl.querySelector(selector);
  const until = async (test, label) => {
    for (let i = 0; i < 35; i++) {
      const result = await test();
      if (result) return result;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw Error(label);
  };
  const drag = (el, dx, dy, cancelled = false) => {
    const touch = (x, y) => new Touch({identifier: 1, target: el, clientX: x, clientY: y});
    const send = (type, touches) => el.dispatchEvent(new TouchEvent(type, {bubbles:true, cancelable:true,touches}));
    send("touchstart", [touch(150, 200)]);
    if (cancelled) send("touchcancel", []);
    assert(send("touchmove", [touch(150 + dx, 200 + dy)]), "Gesture prevented normal scrolling");
    send("touchend", []);
  };
  try {
    const file = await vault.create(path, "# Synthetic note\n");
    await view.openPreview(path);
    assert(!query(".fjg-vcc-preview-hide-keyboard"), "Reading mode should not show the control");
    query(".fjg-vcc-preview-mode-toggle").click();
    const editor = await until(() => query(".fjg-vcc-preview-native-editor .cm-content"), "Editor not mounted");
    const hideButton = query(".fjg-vcc-preview-hide-keyboard");
    assert(hideButton?.querySelector("svg"), "Mobile Hide keyboard button/icon missing");
    editor.focus();
    assert(document.activeElement === editor, "Editor did not receive focus");
    drag(editor, 80, 35);
    drag(editor, 0, -80);
    drag(editor, 0, 80, true);
    assert(document.activeElement === editor, "Wrong or cancelled gesture dismissed focus");
    drag(editor, 5, 80);
    assert(document.activeElement !== editor, "Downward swipe kept the editor focused");
    assert(editor.isConnected, "Downward swipe removed the editor");
    editor.focus();
    hideButton.click();
    assert(document.activeElement !== editor && editor.isConnected, "Hide button did not preserve the open editor");
    view.nativeMarkdownEditor.currentView.editor.setValue("# Still editable");
    await until(async () => (await vault.read(file)).includes("Still editable"), "Changes did not autosave");
    return "PASS: read mode, downward swipe, non-dismissal for horizontal/upward/cancelled gestures, hide button, and native autosave.";
  } finally {
    await view.closePreview({restoreFocus:false});
    const file = vault.getFileByPath(path);
    if (file) await vault.delete(file);
    await view.refresh();
    await view.setState(previousState, {});
  }
})()
