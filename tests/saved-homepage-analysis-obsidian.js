// Native surface acceptance using only fictional documents and feedback; no paid API calls.
// Run: obsidian vault=obsidian-books-test eval "code=$(cat tests/saved-homepage-analysis-obsidian.js)"
(async()=>{
 const vault=app.vault,w=app.workspace;if(vault.getName()!=='obsidian-books-test')throw Error('Synthetic test vault required.');
 const must=(v,m)=>{if(!v)throw Error(m)},wait=(ms=100)=>new Promise(r=>setTimeout(r,ms));
 const until=async(fn,label)=>{for(let i=0;i<80;i++){const r=fn();if(r)return r;await wait()}throw Error(label)};
 const host=app.plugins.getPlugin('vault-control-center');must(host.manifest.version==='0.3.99','Wrong VCC build');
 const folder='Homepage AI QA '+Date.now();let leaf;
 try{
  await vault.createFolder(folder);await vault.createFolder(folder+'/Planning');
  const source=await vault.create(folder+'/Planning/Approved note.md','# Fictional plan\nThe pilot is waiting for an approval.');
  await vault.create(folder+'/New note.md','# A second fictional note');for(let i=0;i<15;i++)await vault.create(folder+'/Planning/Fictional '+i+'.md','# Synthetic note '+i);await vault.createFolder(folder+'/Personnel');await vault.create(folder+'/Personnel/Restricted.md','# Must be excluded');
  const draft=host.homepages.store.fresh(folder);draft.callout='Keep this curated introduction';draft.documents=[{path:source.path,label:'Pinned note',description:'Keep this pin'}];
  let {loaded}=await host.homepages.store.save(draft,null);
  const analysis={format:'vcc-folder-analysis/1',model:'gpt-6.3-astra',effort:'high',reviewed:new Date().toISOString(),evidence:[{path:source.path,revision:source.stat.mtime+':'+source.stat.size,digest:'a'.repeat(64),evidence:'Fictional plan approval pending.',reviewed:new Date().toISOString()}],findings:[{kind:'overview',title:'Fictional pilot',detail:'Approval is pending. <script>not executable</script>',confidence:'documented',sources:[source.path]},{kind:'risk',title:'Approval gap',detail:'No date appears in the source.',confidence:'interpretation',sources:[source.path]},{kind:'next-step',title:'Confirm approval',detail:'Check the timeline without assuming it.',confidence:'recommendation',sources:[source.path]}]};
  ({loaded}=await host.homepages.store.save({...loaded.manifest,analysis},loaded));
  must(loaded.manifest.callout===draft.callout&&loaded.manifest.documents[0].label==='Pinned note','Custom preferences lost.');
  await host.homepages.open(loaded.manifest.page);
  leaf=await until(()=>w.getLeavesOfType('fjg-vcc-saved-homepage').find(l=>l.view.page===loaded.manifest.page),'Saved homepage missing');
  const shadow=()=>leaf.view.contentEl.querySelector('.fjg-vcc-homepage-document')?.shadowRoot;
  let review=await until(()=>shadow()?.querySelector('.hp-analysis'),'AI review missing');
  must(review.textContent.includes('GPT-6.3 Astra')&&review.textContent.includes('High reasoning')&&review.textContent.includes('Fictional pilot'),'Model/review heading missing');
  must(!review.querySelector('script')&&review.textContent.includes('<script>not executable</script>'),'Untrusted content not escaped.');
  must(review.textContent.includes('AI recommendation')&&review.textContent.includes('AI interpretation'),'Evidence labels missing');
  const nav=leaf.view.contentEl.querySelector('.fjg-vcc-homepage-navigation');
  [...nav.querySelectorAll('button')].find(b=>b.textContent.trim()==='Analyze contents').click();
  const picker=await until(()=>(globalThis.activeDocument||leaf.view.contentEl.ownerDocument).querySelector('.fjg-vcc-hp-analysis-picker')||document.querySelector('.fjg-vcc-hp-analysis-picker'),'Analysis picker did not open');
  must(picker.textContent.includes('New note.md')&&!picker.textContent.includes('Restricted.md')&&!picker.textContent.includes('Approved note.md'),'Picker scope, unchanged cache, or sensitivity failed.');
  must(picker.textContent.includes('OpenAI API charges apply'),'Missing billing disclosure');must(!picker.querySelector('input[type=checkbox]:checked'),'Files auto-selected');
  must([...picker.querySelectorAll('button')].some(b=>b.textContent.trim()==='Refresh new or changed files'),'Missing full incremental review option');
  [...picker.querySelectorAll('button')].find(b=>b.textContent.trim()==='Select all matching files').click();
  must(picker.querySelectorAll('input[type=checkbox]:checked').length===16,'Manual selection still limited to 12');
  const modal=picker.closest('.modal');(modal.querySelector('.modal-close-button')||modal.querySelector('.modal-header-button:has(.lucide-x)')).click();await wait(200);
  // A source opens in the VCC reader, not as an external website/file or new workspace tab.
  const sourceButton=review.querySelector('.analysis-sources [data-homepage-action=file]');must(sourceButton,'Missing exact source link');
  sourceButton.click();
  const vcc=await until(()=>w.getLeavesOfType('fjg-vault-control-center').find(l=>l.view.companionSelection()?.file?.path===source.path),'Source did not open in VCC');
  must(vcc.view.companionSelection().file.path===source.path,'Wrong source');
  await vault.modify(source,'# Fictional plan updated\nNew details.');
  let latest=await host.homepages.store.read(loaded.manifest.page);
  ({loaded}=await host.homepages.store.save(latest.manifest,latest));
  must(loaded.manifest.analysis.evidence.length===1&&loaded.raw.includes('reviewed source(s) changed'),'Stale review not marked');
  return JSON.stringify({pass:true,actualVCC:host.manifest.version,reviewRendered:true,modelAndConfidence:true,escaped:true,pickerScope:true,sourceInVCC:true,staleWarning:true,customPinsKept:true,paidApiCalls:0});
 }finally{
  if(leaf)leaf.detach();const f=vault.getFolderByPath(folder);if(f)await vault.trash(f,true);
 }
})().catch(e=>{throw Error(e.stack||e.message)});
