// Native refresh log fixture; no real vault records and no AI calls.
(async()=>{
 const vault=app.vault,w=app.workspace;if(vault.getName()!=='obsidian-books-test')throw Error('Synthetic test vault required.');
 const must=(x,m)=>{if(!x)throw Error(m)},sleep=(ms=150)=>new Promise(r=>setTimeout(r,ms));
 const until=async(fn,m)=>{for(let i=0;i<100;i++){const x=await fn();if(x)return x;await sleep()}throw Error(m)};
 const host=app.plugins.getPlugin('vault-control-center');must(host.manifest.version==='0.4.1','Wrong version');
 const folder='Homepage Change QA '+Date.now();let leaf;
 try{
  await vault.createFolder(folder);
  const original=await vault.create(folder+'/Existing.md','# Initial fictional record'), removed=await vault.create(folder+'/Removed.md','# Synthetic removed record');
  await sleep(700);
  const first=(await host.homepages.store.save(host.homepages.store.fresh(folder),null)).loaded;
  await host.homepages.open(first.manifest.page);
  leaf=await until(()=>w.getLeavesOfType('fjg-vcc-saved-homepage').find(l=>l.view.page===first.manifest.page),'No homepage leaf');
  const root=()=>leaf.view.contentEl.querySelector('.fjg-vcc-homepage-document')?.shadowRoot;
  await until(()=>root()?.querySelector('[aria-label="Refresh history"]'),'Missing date');
  await vault.modify(original,'# Edited fictional record');
  await vault.trash(removed,true);await vault.create(folder+'/Added.md','# Synthetic added record');await sleep(800);
  const refresh=()=>root().querySelector('.topbar [data-homepage-action="refresh"]').click();
  refresh();
  let next=await until(async()=>{const l=await host.homepages.store.read(first.manifest.page);return l.manifest.revision>first.manifest.revision?l:null;},'Refresh not saved');
  must(next.manifest.fileChanges[0].added[0]===folder+'/Added.md','Added path not logged');
  must(next.manifest.fileChanges[0].modified[0]===original.path,'Modified path not logged');
  must(next.manifest.fileChanges[0].removed[0]===folder+'/Removed.md','Removed path not logged');
  let panel=await until(()=>{let p=root()?.querySelector('[aria-label="Refresh history"]');return p?.textContent.includes('−1 removed')?p:null},'Change history did not render');
  must(panel.textContent.includes('Removed.md')&&panel.textContent.includes('Last dashboard refresh'),'Removed name/date missing');
  must(![...panel.querySelectorAll('button')].some(b=>b.textContent==='Removed.md'),'Removed file linked');
  await sleep(1000);const timestamp=next.manifest.lastRefresh;refresh();
  const again=await until(async()=>{const l=await host.homepages.store.read(first.manifest.page);return l.manifest.lastRefresh!==timestamp?l:null},'No-change refresh did not update date');
  must(JSON.stringify(next.manifest.fileChanges)===JSON.stringify(again.manifest.fileChanges),'No-change refresh erased history');
  must(again.manifest.lastReviewRun===undefined,'Unreviewed folder marked reviewed');
  await leaf.view.draw();panel=await until(()=>root()?.querySelector('[aria-label="Refresh history"]'),'Missing after reopen');
  must(panel.textContent.includes('Removed.md'),'Persisted history missing after redraw');
  return JSON.stringify({pass:true,added:1,modified:1,removed:1,noChangeTimestamp:true,persistedHistory:true,paidApiCalls:0});
 }finally{if(leaf)leaf.detach();const f=vault.getFolderByPath(folder);if(f)await vault.trash(f,true);}
})().catch(e=>{throw Error(e.stack||e.message)});
