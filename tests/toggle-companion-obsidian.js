// Exercise both actual VCC buttons and command against the isolated fixture vault.
(async () => {
 if (app.vault.getName() !== 'obsidian-books-test') throw Error('Fixture only');
 const w=app.workspace,vcc=app.plugins.getPlugin('vault-control-center'),quick=app.plugins.getPlugin('fjg-vault-center-companion');
 const assert=(ok,msg)=>{if(!ok)throw Error(msg)},wait=(ms=120)=>new Promise(r=>setTimeout(r,ms)),until=async(fn,msg)=>{for(let i=0;i<40;i++){if(fn())return;await wait()}throw Error(msg)};
 const type='fjg-vcc-companion-actions',dock=w.leftSplit,oldCollapsed=dock.collapsed;
 await vcc.openDashboard();const dashboard=w.getLeavesOfType('fjg-vault-control-center')[0],view=dashboard.view,old=view.getState();
 const target=app.vault.getFileByPath('QA Mobile Quick Actions/Target /Reading.md');
 assert(target,'Fixture note missing');await view.companionPreview(target);await wait();
 const leaf=w.getLeavesOfType(type)[0],panel=leaf.view.contentEl;
 const oldTop=panel.querySelector('[data-global-action="home"]');
 const oldMobile=document.body.classList.contains('is-mobile');
 const visible=()=>!dock.collapsed&&leaf.view.containerEl.getBoundingClientRect().width>0&&leaf.view.containerEl.getBoundingClientRect().height>0&&leaf.view.containerEl.checkVisibility?.()!==false;
 const control=()=>[...view.contentEl.querySelectorAll('.fjg-vcc-quick-actions')].find(b=>b.isShown()&&!b.hidden);
 const read=()=>view.activePreviewFile?.path;
 const click=async()=>{const b=control();assert(b,'VCC Quick Actions button unavailable');b.click();await wait(200)};
 const verify=()=>{assert(w.getLeavesOfType(type).length===1&&w.getLeavesOfType(type)[0]===leaf,'Sidebar was detached or duplicated');assert(panel.querySelector('[data-global-action="home"]')===oldTop,'Sidebar controls remounted');assert(read()===target.path,'Reading pane changed');assert(!document.querySelector('.fjg-vcca-quick-sheet'),'Unexpected modal')};
 try{
  dock.collapse();await until(()=>dock.collapsed,'Start collapsed');
  await click();await until(visible,'VCC first click did not reveal Quick Actions');verify();
  const show=[...panel.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')==='Show shortcuts');
  if(show)show.click();const oldShortcuts=panel.querySelector('.fjg-vcca-global-shortcuts').hidden;
  await click();await until(()=>dock.collapsed,'VCC second click failed to collapse sidebar');verify();
  await click();await until(visible,'VCC third click failed to reopen sidebar');verify();
  assert(panel.querySelector('.fjg-vcca-global-shortcuts').hidden===oldShortcuts,'Shortcut visibility reset');
  const other=w.getLeavesOfType('file-explorer')[0]||w.getLeavesOfType('search')[0];assert(other,'Other native sidebar tab missing');
  await w.revealLeaf(other);await until(()=>!visible()&&!dock.collapsed,'Other native tab not selected');
  await click();await until(visible,'First click with a different sidebar tab did not select Quick Actions');verify();
  const command='fjg-vault-center-companion:open-actions';
  assert(app.commands.executeCommandById(command),'Existing hotkey command not registered');
  await until(()=>dock.collapsed,'Command did not close Quick Actions');
  assert(app.commands.executeCommandById(command),'Existing hotkey command not registered');await until(visible,'Command did not reopen Quick Actions');verify();
  // Explicit reveal stays idempotent for the startup path/internal callers.
  await quick.openActions();await quick.openActions();await until(visible,'Explicit open unexpectedly collapsed');verify();
  // Test the header button when there is no preview, independent of reading button.
  await view.closePreview({restoreFocus:false});await wait();
  const header=()=>view.contentEl.querySelector('.fjg-vcc-quick-actions-header');
  assert(header()?.isShown(),'Dashboard header control unavailable');header().click();
  await until(()=>dock.collapsed,'Header button did not close');header().click();
  await until(visible,'Header button did not reopen');
  await view.companionPreview(target);await wait();verify();
  // Mobile drawer model: collapsed drawers may retain a nonzero rect.
  // Mobile leaves are direct children of the drawer; root can differ.
  const drawer={collapsed:true,collapse(){this.collapsed=true}},r={},otherTab={};
  let reveals=0, mobileVisible=true;
  const mobileLeaf={parent:drawer,getRoot:()=>r,view:{containerEl:{getBoundingClientRect:()=>({width:mobileVisible?250:0,height:500}),checkVisibility:()=>mobileVisible}}};
  const fake={enabled:true,opening:false,app:{workspace:{leftSplit:drawer,rightSplit:otherTab,getLeavesOfType:()=>[mobileLeaf]}},openActions:async()=>{reveals++;drawer.collapsed=false;mobileVisible=true}};
  await quick.toggleActions.call(fake);assert(!drawer.collapsed&&reveals===1,'Collapsed mobile drawer did not open');
  await quick.toggleActions.call(fake);assert(drawer.collapsed&&reveals===1,'Visible mobile drawer did not collapse');
  drawer.collapsed=false;mobileVisible=false;
  await quick.toggleActions.call(fake);assert(!drawer.collapsed&&reveals===2,'Other selected drawer tab did not reveal companion');
  return JSON.stringify({pass:true,nativeToggles:8,mobileDrawerCases:3,otherNativeTab:true,retainedPreview:true,retainedSidebar:true,idempotentOpen:true,header:true,platform:oldMobile?'mobile':'desktop'});
 }finally{document.body.classList.toggle('is-mobile',oldMobile);await view.closePreview({restoreFocus:false});await view.setState(old,{});if(oldCollapsed)dock.collapse();else await quick.openActions()}
})().catch(e=>'FAIL: '+e.stack)
