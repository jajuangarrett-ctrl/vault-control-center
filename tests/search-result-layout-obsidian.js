// Run in the obsidian-books-test fixture, on desktop and with mobile emulation.
(async () => {
  const plugin = app.plugins.getPlugin('vault-control-center'), vault = app.vault;
  if (vault.getName() !== 'obsidian-books-test') throw Error('Fixture only');
  const wait = (n=100) => new Promise(r=>setTimeout(r,n));
  const assert = (ok,msg) => { if(!ok) throw Error(msg); };
  await plugin.openDashboard();
  const view=app.workspace.getLeavesOfType('fjg-vault-control-center')[0].view;
  const old=view.getState(), query='QA294A'+Date.now();
  const created=[];
  const width=view.rootEl.style.width;
  try {
    if(!document.body.classList.contains('is-mobile')) {view.rootEl.style.width='1200px'; await wait();}
    for(const [route,base] of [['areas',plugin.settings.areasFolder],['programs',plugin.settings.programsFolder]]){
      const root=base+'/'+query, trail=root+'/A Very Long Instructor Planning Folder/Weekend 1 - February 19 and 20';
      await vault.createFolder(trail); created.push(root);
      for(let n=0;n<6;n++) await vault.create(trail+'/'+n+' - '+query+' Leadership Identity and Research - Long Title for a Narrow Search Result.md','# Synthetic note');
      await view.refresh();
      view.navigate(route);
      let inp=view.searchInputEl; inp.value=query; inp.dispatchEvent(new Event('input',{bubbles:true}));
      for(let i=0;i<25&&!view.rootEl.querySelector('.fjg-vcc-folder-search-results .fjg-vcc-row');i++) await wait();
      const rows=[...view.rootEl.querySelectorAll('.fjg-vcc-folder-search-results .fjg-vcc-row')];
      assert(rows.length===6,'Expected six matches in '+route+': '+rows.length);
      // Recreate a narrow column opposite the preview, then shrink further.
      rows[0].click();
      for(let i=0;i<20&&!view.activePreviewFile;i++) await wait();
      assert(view.activePreviewFile?.path===rows[0].dataset.filePath,'Preview did not open');
      if (document.body.classList.contains('is-mobile') || !view.rootEl.querySelector('.fjg-vcc-folder-search-panel')?.isShown()) await view.closePreview({restoreFocus:false});
      const panel=view.rootEl.querySelector('.fjg-vcc-folder-search-panel');
      for(const w of ['320px','215px']){
        panel.style.width=w; await wait();
        const current=[...panel.querySelectorAll('.fjg-vcc-row')];
        assert(current.length===6,'Rows changed');
        for(let i=0;i<current.length;i++){
          const row=current[i], title=row.querySelector('.fjg-vcc-row-title'), location=row.querySelector('.fjg-vcc-row-path');
          const rb=row.getBoundingClientRect(), tb=title.getBoundingClientRect(), lb=location.getBoundingClientRect();
          assert(rb.height>=48&&tb.bottom<=lb.top+1&&lb.bottom<=rb.bottom+1,route+' '+w+': text extends past the row '+JSON.stringify({rb,tb,lb,css:getComputedStyle(row).height,display:getComputedStyle(row).display}));
          if(i<current.length-1)assert(rb.bottom<=current[i+1].getBoundingClientRect().top+1,'Rows overlap');
          assert(location.textContent.startsWith('… / A Very Long Instructor Planning Folder / Weekend 1'),'Missing short folder trail');
          assert(location.title===row.dataset.filePath && row.title.startsWith(row.dataset.filePath),'Missing exact path on hover '+JSON.stringify({path:location.title,row:row.title,expected:row.dataset.filePath}));
          assert(getComputedStyle(location).whiteSpace==='nowrap','Path wraps');
        }
      }
      await view.closePreview({restoreFocus:false});
      view.searchInputEl.value='';view.searchInputEl.dispatchEvent(new Event('input',{bubbles:true}));
    }
    return 'PASS: Areas and Programs, 320px and 215px, short paths and full hover, non-overlap and file preview; mobile='+document.body.classList.contains('is-mobile');
  } finally {
    view.rootEl.style.width=width;
    await view.closePreview({restoreFocus:false});
    for(const path of created){const f=vault.getFolderByPath(path);if(f)await vault.delete(f,true);}
    await view.refresh();await view.setState(old,{});
    if(view.searchInputEl) {view.searchInputEl.value='';view.searchInputEl.dispatchEvent(new Event('input',{bubbles:true}));}
  }
})().catch(e=>'FAIL: '+e.stack)
