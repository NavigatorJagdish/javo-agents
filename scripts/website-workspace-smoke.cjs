// Static public website preview: no remote model, tracking or prompt storage.
const {chromium}=require(process.env.JAVO_PLAYWRIGHT_MODULE||'playwright-core');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

(async()=>{
 const browser=await chromium.launch({executablePath:process.env.JAVO_CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  const errors=[],outbound=[];
  page.on('pageerror',e=>errors.push(e.message));
  const base=process.env.JAVO_WEBSITE_URL||'http://127.0.0.1:8976';
  page.on('request',r=>{if(r.method()!=='GET'||new URL(r.url()).origin!==new URL(base).origin)outbound.push(r.url());});
  const capture=async name=>{
   if(!process.env.JAVO_UI_SCREENSHOT_DIR)return;
   fs.mkdirSync(process.env.JAVO_UI_SCREENSHOT_DIR,{recursive:true});
   await page.screenshot({path:path.join(process.env.JAVO_UI_SCREENSHOT_DIR,name+'.png'),animations:'disabled'});
  };
  const noOverflow = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2);
  async function accessibility(label) {
   if (!process.env.JAVO_AXE_PATH) return;
   await page.addScriptTag({path:process.env.JAVO_AXE_PATH});
   const violations = await page.evaluate(async () => (await window.axe.run({runOnly:{
    type:'tag', values:['wcag2a','wcag2aa','wcag21aa'],
   }})).violations.map(({id,nodes})=>({id, targets:nodes.map(node=>node.target)})));
   assert.deepEqual(violations, [], label);
  }
  await page.goto(base+'/',{waitUntil:'networkidle'});
  await page.getByRole('heading',{name:'A local studio for creative work.',exact:true}).waitFor();
  await page.keyboard.press('Tab');
  assert.equal(await page.locator(':focus').innerText(),'Skip to content');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator(':focus').getAttribute('id'),'main-content');
  await page.evaluate(() => scrollTo({top:0, behavior:'instant'}));
  await accessibility('Home dark desktop accessibility');
  await capture('website-home-dark-desktop');
  await page.getByRole('button',{name:'Switch to light mode',exact:true}).click();
  await accessibility('Home light desktop accessibility');
  await capture('website-home-light-desktop');
  for (const width of [320,390,768]) {
   await page.setViewportSize({width,height:844});
   assert(await noOverflow(), `Home overflow at ${width}px`);
  }
  await page.setViewportSize({width:390,height:844});
  await accessibility('Home light mobile accessibility');
  await capture('website-home-light-mobile');
  const menu = page.getByRole('button',{name:'Open navigation menu',exact:true});
  await menu.click();
  await page.getByRole('navigation',{name:'Mobile navigation'}).getByRole('link',{name:'Docs',exact:true}).focus();
  await page.keyboard.press('Escape');
  assert.equal(await menu.getAttribute('aria-expanded'),'false');
  assert.equal(await page.locator(':focus').getAttribute('aria-label'),'Open navigation menu');
  await page.getByRole('button',{name:'Switch to dark mode',exact:true}).click();
  await page.setViewportSize({width:1440,height:900});
  await page.getByRole('link',{name:'Try the workspace',exact:true}).click();
  await page.waitForURL('**/workspace/');
  await page.getByLabel('Workspace prompt',{exact:true}).waitFor();
  assert.equal(await page.locator('.workspace-composer').evaluate(e=>getComputedStyle(e).borderRadius),'22px');
  assert(await noOverflow());
  await accessibility('Workspace dark desktop accessibility');
  await capture('website-workspace-dark-desktop');
  const text='<script>window.UNEXPECTED=true</script> नमस्ते, a private draft';
  for(const [mode,label] of [['chat','Chat'],['voice','Voice'],['image','Image'],['video','Video']]){
   await page.getByLabel('Creation mode').selectOption(mode);
   await page.getByLabel('Workspace prompt').fill(text);
   await page.getByRole('button',{name:'Preview draft',exact:true}).click();
   await page.getByRole('heading',{name:label+' draft preview',exact:true}).waitFor();
   assert.equal(await page.locator('.workspace-review blockquote').innerText(),text);
   assert.equal(await page.locator('.workspace-review script').count(),0);
   assert(!(await page.evaluate(()=>JSON.stringify(localStorage))).includes('private draft'));
   assert(!page.url().includes('private'));
   await page.getByRole('button',{name:'Clear preview',exact:true}).click();
  }
  await page.getByLabel('Workspace prompt').fill('x'.repeat(801));
  await page.getByLabel('Creation mode').selectOption('voice');
  assert.equal(await page.getByRole('button',{name:'Preview draft'}).isDisabled(),true);
  assert.equal((await page.getByLabel('Workspace prompt').inputValue()).length,801);
  await page.getByLabel('Workspace prompt').fill('');
  await page.getByRole('button',{name:'Switch to light mode',exact:true}).click();
  await accessibility('Workspace light desktop accessibility');
  await capture('website-workspace-light-desktop');
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false,'Mobile overflow');
  await capture('website-workspace-light-mobile');
  await page.getByRole('button',{name:'Switch to dark mode',exact:true}).click();
  await capture('website-workspace-dark-mobile');
  await accessibility('Workspace dark mobile accessibility');
  const paths = await page.locator('a[href^="/"]').evaluateAll(links => [...new Set(links.map(link => link.pathname))]);
  for (const pathname of paths) {
   assert((await page.request.get(base+pathname)).ok(), `Broken internal route ${pathname}`);
  }
  await page.getByRole('button',{name:'Open navigation menu',exact:true}).click();
  await page.getByRole('navigation',{name:'Mobile navigation'}).getByRole('link',{name:'Docs',exact:true}).click();
  await page.waitForURL('**/docs/');
  await page.goBack();
  await page.getByLabel('Workspace prompt').waitFor();
  await page.reload({waitUntil:'networkidle'});
  assert.equal(await page.getByLabel('Workspace prompt').inputValue(),'');
  assert.deepEqual(errors,[]);
  assert.deepEqual(outbound,[],'Public draft preview sent outbound or mutation requests');
  const privatePage = await browser.newPage();
  await privatePage.addInitScript(() => {
   Storage.prototype.getItem = Storage.prototype.setItem = () => { throw new DOMException('Storage blocked', 'SecurityError'); };
  });
  await privatePage.goto(base+'/',{waitUntil:'networkidle'});
  await privatePage.getByRole('button',{name:'Switch to light mode',exact:true}).click();
  assert.equal(await privatePage.locator('html').getAttribute('class'),'');
  console.log('WEBSITE_HOME_NAVIGATION_AND_WORKSPACE_PREVIEW_OK'+(process.env.JAVO_AXE_PATH?' (axe WCAG checks passed)':''));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
