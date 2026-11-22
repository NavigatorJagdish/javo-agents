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
  for(const route of ['/','/workspace/']){
   await page.goto(base+route,{waitUntil:'networkidle'});
   await page.getByLabel('Workspace prompt',{exact:true}).waitFor();
   assert.equal(await page.locator('.workspace-composer').evaluate(e=>getComputedStyle(e).borderRadius),'22px');
   assert.equal(await page.locator('body').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(9, 9, 10)');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false);
   await capture(route==='/'?'website-home-dark-desktop':'website-workspace-dark-desktop');
  }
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
  await capture('website-workspace-light-desktop');
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false,'Mobile overflow');
  await capture('website-workspace-light-mobile');
  await page.getByRole('button',{name:'Switch to dark mode',exact:true}).click();
  await capture('website-workspace-dark-mobile');
  await page.getByRole('button',{name:'Open navigation menu',exact:true}).click();
  await page.getByRole('navigation',{name:'Mobile navigation'}).getByRole('link',{name:'Docs',exact:true}).click();
  await page.waitForURL('**/docs/');
  await page.goBack();
  await page.getByLabel('Workspace prompt').waitFor();
  await page.reload({waitUntil:'networkidle'});
  assert.equal(await page.getByLabel('Workspace prompt').inputValue(),'');
  assert.deepEqual(errors,[]);
  assert.deepEqual(outbound,[],'Public draft preview sent outbound or mutation requests');
  console.log('WEBSITE_WORKSPACE_PREVIEW_AND_RESPONSIVE_UI_OK');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
