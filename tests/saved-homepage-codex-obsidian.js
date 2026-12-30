// Synthetic-only native Codex plan acceptance; one small subscription review.
// Set QA_CODEX_FIXTURES in the prepended eval code to a directory of synthetic documents.
(async()=>{
 const vault=app.vault,w=app.workspace;if(vault.getName()!=='obsidian-books-test')throw Error('Synthetic test vault required.');
 const must=(v,m)=>{if(!v)throw Error(m)},wait=(ms=150)=>new Promise(r=>setTimeout(r,ms));
 const until=async(fn,label,n=80)=>{for(let i=0;i<n;i++){const r=await fn();if(r)return r;await wait()}throw Error(label)};
 const host=app.plugins.getPlugin('vault-control-center');must(host.manifest.version==='0.4.0','Wrong VCC build');
 const folder='Homepage Codex QA '+Date.now();let leaf,picker;
 try{
  await vault.createFolder(folder);await vault.createFolder(folder+'/Planning');await vault.createFolder(folder+'/Personnel');
  await vault.create(folder+'/Planning/Approved note.md','# Fictional pilot\nThe fictional Cedar pilot awaits board approval; no deadline established.');
  await vault.create(folder+'/Personnel/Excluded.md','# Must never review');
  const fs=require('node:fs'),path=require('node:path');
  for(const name of ['Budget.xlsx','Brief.docx','Update.pdf','Plan.pptx']){
    const bytes=fs.readFileSync(path.join(QA_CODEX_FIXTURES,name));await vault.createBinary(folder+'/Planning/'+name,bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
  }
  await wait(2500);
  const draft=host.homepages.store.fresh(folder);draft.callout='Keep this curated introduction';
  let {loaded}=await host.homepages.store.save(draft,null);
  await host.homepages.open(loaded.manifest.page);
  leaf=await until(()=>w.getLeavesOfType('fjg-vcc-saved-homepage').find(l=>l.view.page===loaded.manifest.page),'Saved homepage missing');
  const nav=leaf.view.contentEl.querySelector('.fjg-vcc-homepage-navigation');
  [...nav.querySelectorAll('button')].find(b=>b.textContent.trim()==='Analyze contents').click();
  picker=await until(()=>[...(globalThis.activeDocument||leaf.view.contentEl.ownerDocument).querySelectorAll('.fjg-vcc-hp-analysis-picker')].at(-1)||[...document.querySelectorAll('.fjg-vcc-hp-analysis-picker')].at(-1),'Analysis picker did not open');
  const provider=picker.querySelector('select[aria-label="Review provider"]');must(provider,'Provider selector missing');must(provider.value==='codex','Codex not default on Mac');
  must([...provider.options].some(o=>o.value==='codex'),'Codex option missing');
  provider.value='codex';provider.dispatchEvent(new Event('change',{bubbles:true}));must(picker.textContent.includes('No fallback to API'),'Missing explicit billing warning');
  [...picker.querySelectorAll('button')].find(b=>b.textContent.trim()==='Review all eligible files').click();
  let latest;
  await until(async()=>{const candidate=await host.homepages.store.read(loaded.manifest.page);if(candidate.manifest.analysis){latest=candidate;return true;}const statuses=[...picker.querySelectorAll('p[role=status]')].map(x=>x.textContent);if(statuses.some(s=>/failed|unavailable|could not|requires|attempted a tool|limit reached|timed out|changed during review|nothing was overwritten/i.test(s)))throw Error(statuses.join(' / '));return false;},'Codex review did not finish',1200);
  must(latest.manifest.analysis.provider==='codex'&&latest.manifest.analysis.model==='gpt-6-astra','Wrong provider/model');
  must(latest.manifest.analysis.evidence.length===5&&latest.manifest.analysis.coverage.eligible===5,'Not all file types reviewed');
  must(latest.manifest.analysis.coverage.excluded===1,'Sensitive path not excluded');
  must(latest.manifest.callout===draft.callout,'Customization lost');
  const evidence=latest.manifest.analysis.evidence;
  const facts={'Approved note.md':/cedar/i,'Budget.xlsx':/47|forty.seven/i,'Brief.docx':/maple/i,'Update.pdf':/orchid/i,'Plan.pptx':/willow/i};
  for(const e of evidence)must(facts[e.path.split('/').pop()].test(e.evidence),'Missing fictional fact in '+e.path.split('/').pop());
  must(latest.raw.includes('GPT-6 Astra · Codex plan'),'Wrong provider displayed');
  return JSON.stringify({pass:true,model:latest.manifest.analysis.model,provider:'codex',reviewed:evidence.length,excluded:1,customization:true,actualCodexPlanReview:true});
 }finally{if(picker?.isConnected){const close=picker.closest('.modal')?.querySelector('.modal-close-button');close?.click();}if(leaf)leaf.detach();const f=vault.getFolderByPath(folder);if(f)await vault.trash(f,true);}
})().catch(e=>{throw Error(e.stack||e.message)});
