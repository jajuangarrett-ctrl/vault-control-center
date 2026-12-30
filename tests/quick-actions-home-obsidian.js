// Run in the obsidian-books-test fixture with both plugins installed, on desktop and in mobile emulation.
(async () => {
  if (app.vault.getName() !== 'obsidian-books-test') throw Error('Fixture only');
  const w = app.workspace, vcc = app.plugins.getPlugin('vault-control-center');
  const quick = app.plugins.getPlugin('fjg-vault-center-companion');
  const type = 'fjg-vault-control-center', sidebarType = 'fjg-vcc-companion-actions';
  const modal = () => document.querySelector('.fjg-vcca-quick-sheet');
  const wait = (time = 100) => new Promise(r => setTimeout(r, time));
  const assert = (ok, message) => { if (!ok) throw Error(message); };
  const homeButton = root => [...(root?.querySelectorAll('button') ?? [])]
    .find(b => b.getAttribute('aria-label') === 'Vault Control Center Home');
  const tap = root => {
    const b = homeButton(root);
    assert(b && !b.disabled && b.isShown(), 'Home not visible and enabled');
    b.click();
  };
  const file = app.vault.getFileByPath('QA Mobile Quick Actions/Target /Reading.md');
  assert(file, 'Missing test note');
  await vcc.openDashboard();
  const leaf = w.getLeavesOfType(type)[0], view = leaf.view, original = view.getState();
  const assertHome = async () => {
    for(let i=0;i<25&&(view.route!=='home'||view.rootEl.hasAttribute('data-preview-open'));i++) await wait();
    assert(w.getLeavesOfType(type).length === 1 && w.getLeavesOfType(type)[0] === leaf, 'Dashboard not reused');
    assert(view.route === 'home' && !view.activePreviewFile && !view.rootEl.hasAttribute('data-preview-open'), 'Did not land on Home without preview: '+JSON.stringify({route:view.route,preview:!!view.activePreviewFile, open:view.rootEl.hasAttribute('data-preview-open'),modal:!!modal()}));
  };
  const sidebar = () => w.getLeavesOfType(sidebarType)[0]?.view.contentEl;
  try {
    for (const route of ['programs', 'areas', 'all-files', 'recent', 'settings', 'home']) {
      view.navigate(route);
      await view.companionPreview(file);
      quick.openQuickActions(leaf);
      await wait();
      tap(modal());
      await wait(220);
      await assertHome();
    }

    // Global command, with focus on an unrelated note.
    const note = w.getLeaf('tab');
    try {
      await note.openFile(file);
      view.navigate('all-files');
      w.setActiveLeaf(note, {focus:true});
      quick.openQuickActions();
      await wait();
      tap(modal());
      await wait(220);
      await assertHome();
      assert(note.view.file === file, 'Unrelated tab was replaced');
    } finally { note.detach(); }

    if (!document.body.classList.contains('is-mobile')) {
      await quick.openActions();
      await wait();
      const panel = sidebar();
      const home = homeButton(panel);
      await view.companionReveal(file.parent);
      await wait();
      const browse = [...panel.querySelectorAll('button')].find(b => b.textContent.trim() === 'Browse folder');
      assert(browse, 'Sidebar folder button missing');
      browse.click();
      await wait();
      assert(panel.querySelector('.fjg-vcca-browser'), 'Sidebar folder contents did not open');
      assert(homeButton(panel) === home, 'Home button was replaced by browsing');
      const bar = panel.querySelector('.fjg-vcca-home-bar');
      assert(getComputedStyle(bar).position === 'sticky', 'Sidebar Home not sticky');
      const scroller = [...(function*(el){for(;el;el=el.parentElement)yield el})(bar.parentElement)]
        .find(el=>/(auto|scroll)/.test(getComputedStyle(el).overflowY));
      if(scroller){
        const before = bar.getBoundingClientRect().top, pad = panel.querySelector('.fjg-vcca-panel-body').createDiv({attr:{style:'height: 1500px'}});
        try {scroller.scrollTop=500; await wait(); assert(scroller.scrollTop>0 && bar.getBoundingClientRect().top>=before-22,'Home scrolled away '+JSON.stringify({before,after:bar.getBoundingClientRect().top,scroll:scroller.scrollTop,scroller:scroller.className}));}
        finally {pad.remove();scroller.scrollTop=0;}
      }
      tap(panel);
      await wait(220);
      await assertHome();
    }

    view.navigate('all-files');
    quick.openQuickActions(leaf);
    await wait();
    const search = [...modal().querySelectorAll('button')].find(b => b.textContent.trim() === 'Omnisearch');
    assert(search && !search.disabled, 'Omnisearch dependency missing');
    search.click();
    for(let i=0;i<25&&!document.querySelector(".fjg-vcca-search-home");i++) await wait();
    const searchModal = document.querySelector('.fjg-vcca-search-home')?.closest('.modal');
    tap(searchModal);
    await wait(220);
    await assertHome();

    // When no dashboard is open yet, Home creates exactly one dashboard on Home.
    leaf.detach();
    quick.openQuickActions();
    await wait();
    tap(modal());
    for(let i=0;i<25&&!w.getLeavesOfType(type).length;i++) await wait();
    const reopened = w.getLeavesOfType(type);
    assert(reopened.length === 1 && reopened[0].view.route === 'home', 'Home did not reopen the dashboard');
    return 'PASS: Home from six routes and preview, global Quick Actions, companion search, and no existing dashboard. Desktop sidebar: '+!document.body.classList.contains('is-mobile');
  } finally {
    modal()?.querySelector('.fjg-vcca-sheet-close')?.click();
    document.querySelector('.fjg-vcca-search-home')?.closest('.modal')?.querySelector('.modal-close-button')?.click();
    const live = w.getLeavesOfType(type)[0]?.view;
    if(live) { await live.closePreview({restoreFocus:false}); await live.setState(original, {}); }
  }
})().catch(e=>'FAIL: '+e.stack)
