(async()=>{
 const vault=app.vault,w=app.workspace;if(vault.getName()!=='obsidian-books-test')throw Error('Synthetic test vault required');
 const must=(v,m)=>{if(!v)throw Error(m)},wait=(ms=100)=>new Promise(r=>setTimeout(r,ms)),until=async(fn,msg)=>{for(let i=0;i<90;i++){const r=fn();if(r)return r;await wait()}throw Error(msg);};
 const host=app.plugins.getPlugin('vault-control-center'),folder='Homepage Shift QA '+Date.now();
 const leaves=()=>{const a=[];w.iterateAllLeaves(l=>a.push(l));for(const type of ['markdown','fjg-vcc-saved-homepage','fjg-vault-control-center'])a.push(...w.getLeavesOfType(type));if(w.activeLeaf)a.push(w.activeLeaf);return [...new Set(a)];};const before=leaves();let home;
 try{
  await vault.createFolder(folder);const first=await vault.create(folder+'/First synthetic note.md','# First'),second=await vault.create(folder+'/Second synthetic note.md','# Second');
  const draft=host.homepages.store.fresh(folder);draft.documents=[{path:second.path,label:'Second synthetic file',description:'Featured'}];
  const analysis={format:'vcc-folder-analysis/1',model:'gpt-6.3-astra',effort:'high',reviewed:new Date().toISOString(),evidence:[{path:first.path,revision:first.stat.mtime+':'+first.stat.size,digest:'a'.repeat(64),evidence:'Synthetic source',reviewed:new Date().toISOString()}],findings:[{kind:'overview',title:'Synthetic folder',detail:'Synthetic notes only.',confidence:'documented',sources:[first.path]}]};
  const loaded=(await host.homepages.store.save({...draft,analysis},null)).loaded;
  await host.homepages.open(loaded.manifest.page);
  home=await until(()=>w.getLeavesOfType('fjg-vcc-saved-homepage').find(l=>l.view.page===loaded.manifest.page),'No homepage');
  const shadow=()=>home.view.contentEl.querySelector('.fjg-vcc-homepage-document')?.shadowRoot;
  await until(()=>shadow()?.querySelector('.hp-analysis'),'Missing analysis');
  const surface=()=>home.view.contentEl.querySelector('.fjg-vcc-homepage-document').shadowRoot.querySelector('.homepage-document');
  const firstButton=shadow().querySelector('.analysis-sources [data-homepage-action=file]');
  const shift=b=>b.dispatchEvent(new b.ownerDocument.defaultView.MouseEvent('click',{bubbles:true,composed:true,shiftKey:true,button:0}));
  const initialMarkdown=w.getLeavesOfType('markdown').length;shift(firstButton);
  const right=await until(()=>w.getLeavesOfType('markdown').find(l=>l!==home&&l.getViewState().state?.file===first.path)|| (w.activeLeaf?.getViewState().state?.file===first.path?w.activeLeaf:null),'Shift-click did not open exact source');
  await wait(250);
  const a=home.view.containerEl.getBoundingClientRect(),b=right.view.containerEl.getBoundingClientRect();
  must(a.width>0&&b.width>0&&b.left>=a.right-2,'File did not open to the right of visible homepage');
  must(home.view.page===loaded.manifest.page&&shadow().querySelector('.hp-analysis'),'Homepage was replaced');
  const count=w.getLeavesOfType('markdown').length;must(count===initialMarkdown+1,'Shift-click did not open exactly one split');
  const secondButton=[...shadow().querySelectorAll('.cards [data-homepage-action=file]')].find(b=>b.textContent.includes('Second synthetic file'));
  // Site content and the exact review source remain in the left pane.
  shift(secondButton);await until(()=>right.getViewState().state?.file===second.path,'Right split not reused');
  must(w.getLeavesOfType('markdown').length===count,'Second Shift-click created extra tabs');
  firstButton.click();await until(()=>w.getLeavesOfType('fjg-vault-control-center').find(l=>l.view.companionSelection()?.file?.path===first.path),'Normal link no longer opens in VCC');
  must(right.getViewState().state?.file===second.path,'Normal click changed the right split');
  must(await vault.read(loaded.file)===loaded.raw,'Opening a file rewrote the homepage');
  return JSON.stringify({pass:true,vcc:host.manifest.version,rightSplit:true,homepageVisible:true,sourceAndFeatured:true,reused:true,normalClickInVCC:true,noRewrite:true});
 }finally{
  for(const l of leaves())if((l===home&&home.view.page?.startsWith(folder+'/'))||(!before.includes(l)&&l.getViewState().state?.file?.startsWith(folder+'/')))l.detach();
  const f=vault.getFolderByPath(folder);if(f)await vault.trash(f,true);
 }
})().catch(e=>{throw Error(e.stack||e.message)});
