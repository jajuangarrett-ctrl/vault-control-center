// Synthetic data only. PLAYWRIGHT_MODULE and BROWSER_EXECUTABLE can use an existing local runtime.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
  const out=process.env.HOMEPAGE_EVIDENCE||fs.mkdtempSync(path.join(os.tmpdir(),'vcc-homepage-browser-'));
  fs.mkdirSync(out,{recursive:true});
  for(const [input,output] of [['src/saved-homepage.ts','core.cjs'],['tests/saved-homepage-fixture.ts','fixture.cjs']]) buildSync({entryPoints:[input],bundle:true,platform:'node',format:'cjs',outfile:path.join(out,output)});
  const {renderHomepage}=require(path.join(out,'core.cjs')),{fixture}=require(path.join(out,'fixture.cjs'));
  const m=fixture(),html=renderHomepage(m);fs.writeFileSync(path.join(out,'fixture.html'),html);
  const browser=await chromium.launch({headless:true,...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{}),args:['--no-sandbox']});
  const results=[];
  try {
    for(const width of [390,740,1280,1920]) {
      const page=await browser.newPage({viewport:{width,height:1000},deviceScaleFactor:1});
      const errors=[],network=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url());});
      await page.goto('file://'+path.join(out,'fixture.html'));
      assert.equal(await page.locator('h1').filter({visible:true}).textContent(),m.title);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'horizontal overflow at '+width);
      if(width<=760) {await page.locator('label.nav-open').click();assert(await page.locator('.nav').isVisible());await page.locator('label.nav-close').click();assert(!(await page.locator('.nav').isVisible()));}
      await page.screenshot({path:path.join(out,'homepage-'+width+'.png'),fullPage:true});
      await page.locator('.start a[href="#all-files"]').click();
      assert(await page.locator('#all-files').isVisible()); assert(!(await page.locator('#home').isVisible()));
      assert(await page.locator('#all-files').getByText('Root note.md',{exact:true}).isVisible());
      await page.locator('#all-files details').filter({has:page.locator('summary',{hasText:'Forms & Documents'})}).locator('summary').first().click();
      const file=page.locator('#all-files a').filter({hasText:'Form #1 & consent.pdf'});assert(await file.isVisible());
      const href=await file.getAttribute('href');assert.equal(new URL(href).searchParams.get('file'),'Programs/Example/Forms & Documents/Form #1 & consent.pdf');
      await page.locator('#all-files a[href="#folder-Forms%20%26%20Documents"]').click();assert(await page.locator('section[id="folder-Forms%20%26%20Documents"]').isVisible());
      await page.locator('section[id="folder-Forms%20%26%20Documents"] .folder-back a').click();assert(await page.locator('#all-files').isVisible());
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      assert.deepEqual(errors,[]);assert.deepEqual(network,[]);
      const targets=await page.locator('#all-files a:visible,#all-files summary:visible').evaluateAll(es=>es.map(e=>e.getBoundingClientRect().height));assert(targets.every(h=>h>=44));
      results.push({width,overflow:false,sections:true,folderBack:true,links:true,minTouchHeight:Math.min(...targets),networkRequests:network.length});await page.close();
    }
    fs.writeFileSync(path.join(out,'browser-results.json'),JSON.stringify(results,null,2));console.log(JSON.stringify({passed:true,results,evidence:out}));
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
