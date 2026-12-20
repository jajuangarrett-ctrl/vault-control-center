// Run using Obsidian eval in the isolated fixture vault only.
(async()=>{
const vault=app.vault.getName();
if(vault!=="obsidian-books-test") throw Error("Use the synthetic fixture vault");
const must=(v,m)=>{if(!v)throw Error(m)};
const wait=(ms=250)=>new Promise(r=>setTimeout(r,ms));
const host=app.plugins.getPlugin("vault-control-center");
await host.openDashboard();
host.settings.programsFolder="02 Programs"; // Fixture-only in-memory setting.
const leaf=app.workspace.getLeavesOfType("fjg-vault-control-center")[0],v=leaf.view, root=v.contentEl;
await v.refresh();
await v.closePreview({restoreFocus:false}); await wait();
const button=(text,where=root)=>[...where.querySelectorAll("button")].find(el=>el.textContent.trim()===text);
const home=()=>root.querySelector(".fjg-vcc-folder-home");
const choose=label=>{const b=[...root.querySelectorAll(".fjg-vcc-folder-chip")].find(x=>x.getAttribute("aria-label")==="Open folder "+label);must(b,"missing folder "+label);b.click()};
const a="02 Programs/QA Folder Home A", pinned=a+"/Pinned.md";
v.navigate("home"); v.renderContext().openAllFiles(); v.renderContext().browseFolderHomeFiles("");
choose("02 Programs"); choose("QA Folder Home A"); await wait();
button("Folder Home").click(); await wait();
must(home()?.textContent.includes("First Pilot"),"All Files did not open the first homepage");
must(!home().textContent.includes("Unpinned")&&button("Pinned fileApproved link",home()),"Home is not curated");
root.style.width="390px"; await wait();
const grid=home().querySelector(".fjg-vcc-home-link-grid");
must(getComputedStyle(grid).gridTemplateColumns.trim().split(" ").length===1,"narrow layout not single-column");
must([...home().querySelectorAll(".fjg-vcc-home-link")].every(el=>el.getBoundingClientRect().height>=44),"small tap target");
root.style.width="";
home().querySelector(".fjg-vcc-home-link").click();await wait();
must(v.activePreviewFile?.path===pinned,"pin did not open in same VCC");
await v.closePreview({restoreFocus:false});
button("Browse Files",home()).click();await wait();
must(!home()&&root.textContent.includes("Unpinned"),"Browse Files did not expose unpinned documents");
const created=await app.vault.create(a+"/New Fixture.md","# New");
try {await wait(1700); must(root.textContent.includes("New Fixture"),"vault create did not refresh local browser");} finally {await app.vault.delete(created);}
button("Folder Home").click(); await wait();
must(home()?.textContent.includes("First Pilot"),"could not return from files");
[...home().querySelectorAll(".fjg-vcc-home-link")].find(el=>el.textContent.includes("Other Pilot")).click();
await wait(); must(home()?.textContent.includes("Second Pilot")&&!home().textContent.includes("Pinned file"),"cross-link did not open a distinct home");
v.navigate("programs");
v.renderContext().selectProgram(a); await wait();
must(home()?.textContent.includes("First Pilot"),"Programs did not open the homepage");
button("Edit Home",home()).click();await wait(550);
must(v.activePreviewFile?.path===a+"/Folder Home.md"&&v.markdownPaneMode==="edit","Edit Home did not open editable source");
await v.closePreview({restoreFocus:false});
v.renderContext().selectProgram("02 Programs/QA Ordinary Folder");await wait();
must(root.querySelector(".fjg-vcc-live-overview"),"ordinary folder did not receive a live overview");
return "PASS: All Files and Programs, curated pins, narrow layout and tap targets, same-pane preview, new file refresh, home return, cross-link, edit source, ordinary folder has live overview";
})()
