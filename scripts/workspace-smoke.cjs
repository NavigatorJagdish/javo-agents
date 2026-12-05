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
    await page.getByRole('heading',{name:'Javo',exact:true}).waitFor();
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
    await page.getByRole('button',{name:'Draft a caption',exact:true}).click();
    const input=page.getByLabel('Companion message',{exact:true});
    assert.match(await input.inputValue(),/draft a short caption/i);
    await page.getByRole('button',{name:'Voice',exact:true}).click();
    await page.getByRole('button',{name:'Record a message',exact:true}).waitFor();
    assert.match(await input.inputValue(),/draft a short caption/i);
    await page.getByRole('button',{name:'Voice',exact:true}).click();
    await input.fill('Line one');
    await input.press('Shift+Enter');
    assert.equal(await input.inputValue(),'Line one\n');
    await page.getByRole('button',{name:'New chat',exact:true}).click();
    assert.equal(await input.inputValue(),'');
    assert.equal(writes.length,baseline,'Starter prompts or voice toggle dispatched work');
    await page.setViewportSize({width:390,height:844});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false,'Mobile horizontal overflow');
    await capture('dashboard-dark-mobile');
    await page.evaluate(()=>location.hash='/voice-chat');
    await page.waitForURL(url=>url.hash==='#/');
    await page.getByRole('heading',{name:'Javo',exact:true}).waitFor();
    await page.getByRole('button',{name:'Switch to light mode',exact:true}).click();
    await capture('dashboard-light-mobile');
    assert.deepEqual(errors,[]);
    console.log('UNIFIED_DASHBOARD_COMPOSER_VOICE_AND_RESPONSIVE_UI_OK');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
