// Run with Obsidian CLI in an isolated fixture vault; never use the production vault.
// Requires both plugins and Note Navigator 0.1.38+. Create QA Mobile Quick Actions/Target /Reading.md
// (long enough to scroll) and Same.txt alongside it. Repeat with mobile emulation enabled.
(async()=>{
const w=app.workspace, host=app.plugins.getPlugin('vault-control-center'), quick=app.plugins.getPlugin('fjg-vault-center-companion');
const kind='fjg-vault-control-center';
const must=(v,m)=>{if(!v) throw Error(m)};
const wait=(ms=900)=>new Promise(r=>setTimeout(r,ms));
const actions=()=>document.querySelector('.fjg-vcca-quick-sheet');
const close=()=>actions()?.querySelector('.fjg-vcca-sheet-close')?.click();
const press=(t)=>{const b=[...actions().querySelectorAll('button.fjg-vcca-sheet-action')].find(b=>b.textContent.trim().startsWith(t));must(b&&!b.disabled,'Missing/disabled '+t);b.click()};
const getTabs=()=>{const arr=[];w.iterateRootLeaves(l=>arr.push(l));return arr;};
const report=[];
const dir='QA Mobile Quick Actions/Target ', note=dir+'/Reading.md', other=dir+'/Same.txt';
const narrow=document.body.classList.contains("is-mobile");
await host.openDashboard(); await wait();
const leaf=w.getLeavesOfType(kind)[0], v=leaf.view, root=v.contentEl.querySelector('.fjg-vcc');
if(narrow) root.style.width='390px';
try {
  await v.companionReveal(app.vault.getFolderByPath(dir));
  if(v.activePreviewFile) await v.closePreview({restoreFocus:false});
  const header=root.querySelector('.fjg-vcc-quick-actions-header');
  must(header?.isShown(),'Folder-only button not visible');
  header.click(); await wait();
  must(actions()?.textContent.includes(dir.trimEnd()),'Folder-only context wrong');
  close();
  await v.companionPreview(app.vault.getFileByPath(note));
  await wait(450);
  if(!v.previewDashboardHidden) root.querySelector('.fjg-vcc-preview-dashboard-toggle').click();
  const reading=root.querySelector('.fjg-vcc-quick-actions-reading');
  must(reading?.isShown()&&!header.isShown(),'Reading button did not replace header button');
  const body=root.querySelector('.fjg-vcc-preview-body');
  body.scrollTop=460; const scroll=body.scrollTop;
  const oldTabs=getTabs();
  reading.click(); await wait();
  const sheet=actions();
  must(sheet?.textContent.includes('Reading.md'),'Wrong context');
  must(sheet.querySelectorAll('[data-global-action]').length===11 && sheet.querySelectorAll('.fjg-vcca-sheet-action').length===(quick.canRevealInFinder?5:4),'Missing persistent or context actions');
  if(narrow) {
    must(getComputedStyle(reading.querySelector('.fjg-vcc-quick-actions-label')).display==='none','Icon-only launcher did not fit narrow pane');
    must([...sheet.querySelectorAll('.fjg-vcca-sheet-action')].every(b=>b.getBoundingClientRect().height>=44),'Small touch target');
  }
  close(); await wait();
  must(!actions()&&v.activePreviewFile.path===note&&body.scrollTop===scroll,'Closing sheet changed the document or position');
  report.push('same-document dismiss + persistent shortcuts');
  reading.click(); await wait(); press('Browse This Folder'); await wait();
  must(!actions(),'Quick Actions sheet stacked over Navigator');
  const title=document.querySelector('.fjg-note-toolbar-modal__navigator-heading [title="'+dir+'"]');
  must(title,'Wrong folder opened');
  const rows=[...document.querySelectorAll('.fjg-note-toolbar-modal__row')];
  must(!rows.some(b=>b.textContent.includes('/Other/')),'Wrong folder rows leaked in');
  const target=rows.find(b=>b.textContent.includes(other)); must(target,'Sibling not present');
  target.click(); await wait(650);
  must(v.activePreviewFile?.path===other&&getTabs().every(l=>oldTabs.includes(l)),'Pick did not reuse the originating tab');
  report.push('exact folder and same-tab file routing');
  const write=Object.getOwnPropertyDescriptor(navigator.clipboard,'writeText');
  let copied;
  try {
    Object.defineProperty(navigator.clipboard,'writeText',{configurable:true,value:async path=>{copied=path}});
    reading.click(); await wait(); press('Copy Relative Path'); await wait();
    must(copied===other,'Copy Relative Path did not copy the exact vault-relative path');
  } finally {
    if(write) Object.defineProperty(navigator.clipboard,'writeText',write);
    else delete navigator.clipboard.writeText;
  }
  report.push('exact Copy Relative Path');
  await w.revealLeaf(leaf);
  const orig = app.plugins.getPlugin;
  try {
    app.plugins.getPlugin = function(id){return id==='fjg-note-navigator-toolbar' ? null : orig.call(this,id)};
    reading.click(); await wait();
    const missing=[...actions().querySelectorAll('.fjg-vcca-sheet-action')].find(b=>b.textContent.startsWith('Browse This Folder'));
    must(missing?.disabled&&missing.textContent.includes('Enable or update'),'Missing dependency is not clearly disabled');
    close();
  } finally { app.plugins.getPlugin=orig; }
  const plain=w.getLeaf('tab');
  try {
    await plain.openFile(app.vault.getFileByPath(note));
    w.setActiveLeaf(plain,{focus:true}); await wait();
    must(app.commands.executeCommandById('fjg-vault-center-companion:open-quick-actions-menu'),'Command not registered');
    await wait(); must(actions()?.querySelectorAll('[data-global-action]').length===11 && actions()?.querySelectorAll('.fjg-vcca-sheet-action').length===2,'Command fell back to a hidden VCC selection');
    close();
  } finally { plain.detach(); }
  report.push('dependency guard and global command');
  return 'PASS: '+report.join('; ')+'; narrow='+narrow;
} finally { close(); root.style.width=''; if(v.activePreviewFile) await v.closePreview({restoreFocus:false}); }
})()
