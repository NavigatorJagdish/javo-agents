// Actual built dashboard and isolated runtime; never generate media or contact a model.
const {chromium} = require(process.env.JAVO_PLAYWRIGHT_MODULE || 'playwright-core');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.JAVO_CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  try {
    const page=await browser.newPage({viewport:{width:1440,height:1000}});
    const errors=[],writes=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(r.method()==='POST')writes.push(new URL(r.url()).pathname);});
    await page.goto(process.env.JAVO_SMOKE_URL,{waitUntil:'domcontentloaded'});
    await page.getByLabel('Owner access token').fill(process.env.JAVO_OWNER_ACCESS_TOKEN);
    await page.getByRole('button',{name:'Connect / retry'}).click();
    await page.getByRole('heading',{name:'Javo creative workspace',exact:true}).waitFor();
    const capture=async(name)=>{
      if(!process.env.JAVO_UI_SCREENSHOT_DIR)return;
      fs.mkdirSync(process.env.JAVO_UI_SCREENSHOT_DIR,{recursive:true});
      await page.screenshot({path:path.join(process.env.JAVO_UI_SCREENSHOT_DIR,name+'.png'),animations:'disabled'});
    };
    assert.equal(await page.locator('.workspace-composer').evaluate(e=>getComputedStyle(e).borderRadius),'22px');
    await capture('dashboard-dark-desktop');
    await page.getByRole('button',{name:'Switch to light mode',exact:true}).click();
    await capture('dashboard-light-desktop');
    await page.getByRole('button',{name:'Switch to dark mode',exact:true}).click();
    const baseline=writes.length;
    const secret='Tab-only draft: नमस्ते <script>not executable</script>';
    for(const mode of ['chat','voice','image','video']){
      await page.getByLabel('Creation mode',{exact:true}).selectOption(mode);
      await page.getByLabel('Workspace prompt',{exact:true}).fill(secret+' '+mode);
      await page.getByRole('button',{name:'Open draft in studio',exact:true}).click();
      const label=mode==='chat'?'Companion message':mode==='voice'?'Text to speak':'Generation prompt';
      await page.getByLabel(label,{exact:true}).waitFor();
      assert.equal(await page.getByLabel(label,{exact:true}).inputValue(),secret+' '+mode,'Draft lost during lazy route mount');
      if(mode==='image'||mode==='video')assert.equal(await page.getByLabel('Generation kind').inputValue(),mode);
      assert(!page.url().includes('Tab-only'));
      assert(!(await page.evaluate(()=>JSON.stringify(localStorage))).includes('Tab-only'));
      assert.equal(writes.length,baseline,'Opening a draft must not invoke a generation, model or control POST');
      await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Dashboard',exact:true}).click();
      await page.getByLabel('Workspace prompt',{exact:true}).waitFor();
    }
    // Switching to a shorter mode never silently truncates a previously entered draft.
    await page.getByLabel('Workspace prompt',{exact:true}).fill('x'.repeat(801));
    await page.getByLabel('Creation mode').selectOption('voice');
    assert.equal(await page.getByRole('button',{name:'Open draft in studio'}).isDisabled(),true);
    assert.equal((await page.getByLabel('Workspace prompt').inputValue()).length,801);
    await page.getByLabel('Creation mode').selectOption('chat');
    await page.getByLabel('Workspace prompt').fill('Line one');
    await page.getByLabel('Workspace prompt').press('Shift+Enter');
    assert.equal(await page.getByLabel('Workspace prompt').inputValue(),'Line one\n');
    await page.getByLabel('Workspace prompt').fill('');
    await page.setViewportSize({width:390,height:844});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false,'Mobile horizontal overflow');
    await capture('dashboard-dark-mobile');
    await page.getByRole('button',{name:'Open navigation menu',exact:true}).click();
    await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Voice',exact:true}).click();
    await page.getByRole('heading',{name:'Javo companion',exact:true}).waitFor();
    assert.equal(await page.getByLabel('Companion message').inputValue(),'','Consumed draft resurfaced');
    await page.getByRole('button',{name:'Open navigation menu',exact:true}).click();
    await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Dashboard',exact:true}).click();
    await page.getByRole('button',{name:'Switch to light mode',exact:true}).click();
    await capture('dashboard-light-mobile');
    assert.deepEqual(errors,[]);
    console.log('WORKSPACE_DRAFT_HANDOFF_AND_RESPONSIVE_UI_OK');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
