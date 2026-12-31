// Run only in obsidian-books-test, using the actual Objective Manager plugin.
// Invocation: obsidian vault=obsidian-books-test eval "code=$(cat tests/saved-homepage-objectives-obsidian.js)"
// Requires the integrated VCC build already installed, and Objective Manager 0.30.81+.
(async()=>{
  const vault=app.vault,w=app.workspace;
  if(vault.getName()!=='obsidian-books-test')throw Error('Synthetic test vault required.');
  const vcc=app.plugins.getPlugin('vault-control-center'),om=app.plugins.getPlugin('fjg-task-manager'),service=om?.workspaceService;
  const must=(v,m)=>{if(!v)throw Error(m)},wait=(ms=100)=>new Promise(r=>setTimeout(r,ms));
  const until=async(fn,label)=>{for(let i=0;i<100;i++){const r=fn();if(r)return r;await wait()}throw Error(label)};
  must(vcc?.homepages?.store&&service&&typeof om.openHomepageObjectiveV1==='function'&&typeof om.openHomepageActionV1==='function','Actual VCC and Objective Manager integration required.');
  const stamp=Date.now().toString(),base='03 Areas',topic=base+'/Homepage Objectives QA '+stamp,nested=topic+'/Career Services Tasks',outside=topic+' East',other=outside+'/Career Services Tasks';
  const title='Review career resources '+stamp,actionTitle='Verify arrangements '+stamp,notes='Exact synthetic primary action notes '+stamp;
  const created=[],leafList=()=>{const all=[];w.iterateRootLeaves(l=>all.push(l));return all};
  const earlier=leafList();
  // Obsidian can host a native modal in the active popout document rather than
  // the CLI evaluator's main document. Inspect both, only matching this fixture.
  const modal=()=>[...new Set([document,typeof activeDocument!=='undefined'?activeDocument:document,homeLeaf?.view.contentEl.ownerDocument||document])]
    .flatMap(doc=>[...doc.querySelectorAll('.modal.fjg-objective-workspace-shell')]).find(m=>m.textContent.includes(stamp));
  const close=m=>m?.querySelector('.modal-close-button, .modal-header-button:has(.lucide-x)')?.click();
  const ensure=async(path)=>{if(!vault.getAbstractFileByPath(path)){await vault.createFolder(path);created.push(path)}};
  const btn=(host,label)=>[...host.querySelectorAll('button')].find(e=>e.textContent.trim()===label);
  let homeLeaf;
  try{
    for(const folder of [base,topic,nested,outside,other])await ensure(folder);
    await vault.create(topic+'/Ordinary notes.md','# Synthetic capture\n\n- [ ] This ordinary bullet must never be promoted.');
    await service.refresh();
    const primary=await service.createTask({title,status:'do-soon',due:'2027-01-09',scheduledFor:'2027-01-05',destination:nested,details:'Synthetic canonical objective'});
    const different=await service.createTask({title,status:'do-soon',destination:other,details:'Competing sibling objective excluded'});
    const action=await service.addSubtask(primary.record.task_id,actionTitle,{due:'2027-01-08',status:'waiting',notes});
    await service.addSubtask(different.record.task_id,actionTitle,{status:'do-first',notes:'Competing sibling action, must never be opened'});
    // Reload canonical records from the manager, not a stub, after synthetic writes.
    await service.refresh();
    const parent=service.getById(primary.record.task_id);
    must(parent.taskFile.path.startsWith(nested+'/'),'Expected objective in nested task folder.');
    const result=await vcc.homepages.store.save(vcc.homepages.store.fresh(topic),null);
    const page=result.loaded.manifest.page;
    await vcc.openDashboard();
    const dashboard=w.getLeavesOfType('fjg-vault-control-center')[0];
    must(dashboard,'VCC missing');
    await dashboard.view.openHtml(page);
    must(w.getLeavesOfType('fjg-vcc-saved-homepage').some(l=>l.view.page===page),'HTML catalog did not open full homepage');
    await w.revealLeaf(dashboard);
    must(await dashboard.view.companionPreviewFromSidebar(vault.getFileByPath(page)),'Sidebar route failed');
    must(w.getLeavesOfType('fjg-vcc-saved-homepage').filter(l=>l.view.page===page).length===1,'Duplicate homepage');
    homeLeaf=await until(()=>w.getLeavesOfType('fjg-vcc-saved-homepage').find(l=>l.view.page===page),'Saved homepage not opened.');
    const shadow=await until(()=>homeLeaf.view.contentEl.querySelector('.fjg-vcc-homepage-document')?.shadowRoot,'Homepage shadow missing.');
    const section=await until(()=>shadow.querySelector('.fjg-homepage-objectives'),'Objectives section missing. Install integrated VCC build in the fixture before running.');
    must(section.textContent.includes('1 open objective · 1 open action'),'Recursive scope or counts failed.');
    must([...section.querySelectorAll('button')].filter(e=>e.textContent.trim()===title).length===1,'Sibling folder leaked or canonical objective missing.');
    must(!section.textContent.includes('This ordinary bullet'),'Ordinary Markdown checkbox incorrectly promoted.');
    must(section.textContent.includes('When: 2027-01-05')&&section.textContent.includes('Due: 2027-01-09'),'Dates missing.');
    const baseline=leafList(),activeFile=w.getActiveFile()?.path;
    const noMarkdown=()=>{const current=leafList();must(current.length===baseline.length&&current.every(l=>baseline.includes(l)),'Objective opened a new workspace tab.');must(w.getActiveFile()?.path===activeFile,'Objective click opened a Markdown file.');};
    const objectiveButton=btn(section,title);must(objectiveButton&&!objectiveButton.disabled,'Objective link unavailable.');
    objectiveButton.click();
    const objectiveModal=await until(()=>modal()?.querySelector('.modal-title')?.textContent.trim()===title&&modal(),'Actual ObjectiveManager workspace did not open.');
    must(!objectiveModal.classList.contains('fjg-action-workspace'),'Objective routed to action modal.');
    const statusControl=objectiveModal.querySelector('select[aria-label^="Status for "]');
    must(statusControl&&!statusControl.disabled&&statusControl.value==='do-soon','Full editable objective status missing.');
    must(btn(objectiveModal,'When 2027-01-05')&&btn(objectiveModal,'Due 2027-01-09')&&btn(objectiveModal,'People: None')&&btn(objectiveModal,'Update')&&btn(objectiveModal,'Add action')&&objectiveModal.querySelector('details.fjg-task-more'),'Full native Objective Manager edit options missing.');
    statusControl.value='waiting';statusControl.dispatchEvent(new Event('change',{bubbles:true}));
    await until(()=>service.getById(primary.record.task_id).record.status==='waiting','Objective status not persisted via native editor.');
    await until(()=>objectiveModal.querySelector('select[aria-label^="Status for "]')?.value==='waiting','Objective status not refreshed.');
    noMarkdown();
    close(objectiveModal);await until(()=>!modal(),'Objective modal did not close.');
    const liveSection=await until(()=>{const s=shadow.querySelector('.fjg-homepage-objectives');return s?.textContent.includes('Waiting · When: 2027-01-05')&&s},'Homepage objective status did not refresh after editor close.');
    const actionButton=btn(liveSection,actionTitle);must(actionButton&&!actionButton.disabled,'Action link unavailable.');
    actionButton.closest('details').open=true;
    actionButton.click();
    const actionModal=await until(()=>modal()?.classList.contains('fjg-action-workspace')&&modal(),'Actual ActionWorkspaceModal did not open.');
    must(actionModal.querySelector('.modal-title')?.textContent.trim()===actionTitle,'Wrong action title.');
    must(actionModal.querySelector('.fjg-action-workspace-fields textarea')?.value===notes,'Wrong action opened (exact notes identity mismatch).');
    must(actionModal.textContent.includes('Action in '+title),'Action missing parent objective context.');
    const actionStatus=actionModal.querySelector('.fjg-action-workspace-fields select');
    must(actionStatus&&!actionStatus.disabled&&actionStatus.value==='waiting'&&btn(actionModal,'Save action'),'Action full native editor missing.');
    actionStatus.value='completed';btn(actionModal,'Save action').click();
    await until(()=>service.getById(primary.record.task_id).record.subtasks.find(a=>a.id===action.id)?.status==='completed','Action status not persisted via native editor.');
    noMarkdown();
    close(actionModal);await until(()=>!modal(),'Action modal did not close.');
    await until(()=>shadow.querySelector('.fjg-homepage-objectives')?.textContent.includes('1 open objective · 0 open actions'),'Homepage action count not refreshed after editor close.');
    const beforeRefresh=await vault.read(vault.getFileByPath(page));
    const refresh=btn(shadow.querySelector('.fjg-homepage-objectives'),'Refresh objectives');must(refresh&&!refresh.disabled,'Refresh objectives control missing.');
    refresh.click();
    await until(()=>shadow.querySelector('.fjg-homepage-objectives')?.textContent.includes('1 open objective · 0 open actions'),'Refresh did not update live action counts.');
    must(await vault.read(vault.getFileByPath(page))===beforeRefresh,'Refresh objectives rewrote the saved homepage.');
    noMarkdown();
    return JSON.stringify({pass:true,refreshOnly:true,actualObjectiveManager:om.manifest.version,vcc:vcc.manifest.version,nestedTaskFolder:true,canonicalScope:true,exactObjectiveModal:true,editableObjectiveStatus:true,editableActionStatus:true,autoRefreshOnClose:true,exactActionModal:true,detailsIdentity:true,dates:true,noMarkdown:true,noNewTabs:true});
  }finally{
    close(modal());
    if(homeLeaf&&!earlier.includes(homeLeaf))homeLeaf.detach();
    // Allow asynchronous fixture-vault metadata observers to finish before cleanup.
    await wait(1000);
    // Only delete newly created, synthetic QA paths. Never touch the parent area or pre-existing records.
    for(const path of [topic,outside])if(created.includes(path)){const ownFixture=vault.getFolderByPath(path);if(ownFixture)await vault.trash(ownFixture,true)}
    if(created.includes(base)){const f=vault.getFolderByPath(base);if(f&&!f.children.length)await vault.trash(f,true)}
    await service.refresh();
  }
})().catch(e=>{throw Error(e.stack||e.message)})
