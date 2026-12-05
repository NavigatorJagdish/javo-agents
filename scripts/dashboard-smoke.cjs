// Runs against a temporary local backend; credentials are supplied only in env.
const { chromium } = require(process.env.JAVO_PLAYWRIGHT_MODULE || 'playwright-core');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.JAVO_CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true,
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const modelList = '**/api/settings/ai-providers/openai/models';
    if (!process.env.JAVO_RUNTIME_EXE) {
      await page.route(modelList, async route => {
        const response = await route.fetch();
        const body = await response.json();
        // Simulate an old list in the tab. The real runtime still checks the current models.
        body.models.push({id:'gpt-4o-mini', name:'Old catalog model', selectable:true});
        await route.fulfill({response, json:body});
      });
    }
    await page.goto(process.env.JAVO_SMOKE_URL, { waitUntil: 'domcontentloaded' });
    await page.getByLabel('Owner access token').fill(process.env.JAVO_OWNER_ACCESS_TOKEN);
    await page.getByRole('button', { name: 'Connect / retry' }).click();
    await page.getByRole('heading', { name: 'Local runtime', exact: true }).waitFor();
    assert.equal(await page.evaluate(() => performance.getEntriesByType('resource')
      .some(entry => /\/(Analytics|Workflows)-[^/]+\.js/.test(entry.name))), false,
      'Heavy routes should not download on initial dashboard load');
    await page.getByRole('button', { name: 'Autopilot: OFF' }).click();
    await page.getByRole('button', { name: 'Autopilot: ON' }).waitFor();
    await page.getByText('Content', { exact: true }).click();
    await page.getByRole('heading', { name: 'Content workflow' }).waitFor();
    await page.getByLabel('Local folder path').fill(process.env.JAVO_SMOKE_CONTENT);
    await page.getByRole('button', { name: 'Scan folder', exact: true }).click();
    await page.getByText('1 files discovered; 1 imported.', { exact: true }).waitFor();
    await page.getByLabel('Asset', { exact: true }).selectOption({ label: 'sample (text)' });
    await page.getByRole('button', { name: 'Add local simulation destination' }).click();
    await page.getByText(/Disconnected simulation destination created/).waitFor();
    await page.getByLabel('Caption', { exact: true }).fill('Browser verified caption');
    await page.getByRole('button', { name: 'Suggest posting time', exact: true }).click();
    await page.getByRole('status').filter({hasText:'15 minutes ahead'}).waitFor();
    assert.match(await page.getByLabel(/Planned time/).inputValue(), /^\d{4}-\d{2}-\d{2}T18:00$/);
    await page.getByRole('button', { name: 'Save schedule', exact: true }).click();
    await page.getByText(/Schedule saved. Open its preview/).waitFor();
    await page.getByRole('button', { name: 'Review preview', exact: true }).click();
    await page.getByRole('heading', { name: 'Exact review snapshot' }).waitFor();
    await page.getByRole('button', { name: 'Approve this snapshot for simulation' }).click();
    await page.getByText(/This exact snapshot is approved for simulation/).waitFor();
    await page.getByRole('button', { name: 'Simulate now', exact: true }).click();
    await page.getByRole('heading', { name: 'Receipt: simulated', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Load saved receipt', exact: true }).click();
    await page.getByText('Simulation only: no social media post was published.', { exact: true }).waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    assert(await page.getByRole('heading', { name: 'Content workflow' }).isVisible());
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 2), false, 'Mobile page overflows horizontally');
    await page.setViewportSize({ width: 1360, height: 900 });
    // Normal chat is separate from audio and from explicit runtime commands.
    await page.evaluate(() => { location.hash = '/chat'; });
    await page.getByRole('heading', { name: 'Javo', exact: true }).waitFor();
    let conversation = page.getByRole('log', { name: 'Companion conversation' });
    assert.equal(await page.getByRole('heading',{name:'Voice studio',exact:true}).count(),0);
    assert.equal(await page.getByRole('button',{name:'Resume autopilot',exact:true}).count(),0);
    async function sendAdvice(text, expected=200) {
      await page.getByLabel('Companion message',{exact:true}).fill(text);
      const submitted=page.waitForResponse(r=>r.url().endsWith('/api/chat/message')&&r.request().method()==='POST');
      await page.getByRole('button',{name:'Send',exact:true}).click();
      assert.equal((await submitted).status(),expected);
    }
    if(!process.env.JAVO_RUNTIME_EXE){
      await sendAdvice('Write a short test caption');
      await conversation.getByText('Fixture Javo reply: Write a short test caption; prior turns: 0',{exact:true}).waitFor();
      await conversation.getByText(/OpenAI ·/).waitFor();
      await sendAdvice('Make the draft shorter');
      await conversation.getByText('Fixture Javo reply: Make the draft shorter; prior turns: 2',{exact:true}).waitFor();
      assert(!(await page.evaluate(()=>JSON.stringify(localStorage))).includes('short test caption'));
      const model = page.getByLabel('Chat model', {exact:true});
      await model.selectOption('gpt-4o-mini');
      await page.unroute(modelList);
      let requests = 0;
      page.on('request', request => {
        if (request.url().endsWith('/api/chat/message') && request.method() === 'POST') requests++;
      });
      const refreshed = page.waitForResponse('**/api/settings/ai-providers/openai/models?refresh=true');
      await sendAdvice('Keep this draft after model retirement', 409);
      assert.equal((await refreshed).status(), 200);
      await model.getByRole('option', {name:'Auto · gpt-6-luna',exact:true}).waitFor({state:'attached'});
      assert.equal(await model.inputValue(), '');
      assert.equal(await page.getByLabel('Companion message').inputValue(), 'Keep this draft after model retirement');
      assert.equal(requests, 1, 'Model refresh should not replay a user message');
      await page.getByRole('button', {name:'Send',exact:true}).click();
      await conversation.getByText('Fixture Javo reply: Keep this draft after model retirement; prior turns: 4', {exact:true}).waitFor();
      assert.equal(requests, 2);
      console.log('CHAT_STALE_MODEL_REFRESH_PRESERVES_DRAFT_WITHOUT_REPLAY_OK');
    } else {
      // Frozen acceptance has no external-service injection or paid credentials.
      await sendAdvice('No cloud activation means no request',503);
      await page.getByRole('status').filter({hasText:/Connect an API key/}).waitFor();
      assert.equal(await page.getByLabel('Companion message').inputValue(),'No cloud activation means no request');
    }
    await page.getByRole('button',{name:'Voice',exact:true}).click();
    conversation=page.getByRole('log',{name:'Companion conversation'});
    await page.getByRole('button',{name:'Emergency stop',exact:true}).click();
    await conversation.getByText('Runtime result · emergency_stopped',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Resume autopilot',exact:true}).click();
    await page.getByRole('button',{name:'Confirm resume',exact:true}).waitFor();
    const paused=await page.request.get(new URL('/api/security/autopilot-status',process.env.JAVO_SMOKE_URL).href,{headers:{Authorization:'Bearer '+process.env.JAVO_OWNER_ACCESS_TOKEN}});
    assert.equal((await paused.json()).emergency_stopped,true,'Resume ran before confirmation');
    await page.getByRole('button',{name:'Confirm resume',exact:true}).click();
    await conversation.getByText('Runtime result · resumed',{exact:true}).waitFor();
    await page.getByRole('button',{name:'New chat',exact:true}).click();
    assert.equal(await conversation.getByText(/Runtime result/).count(),0);
    console.log('SEPARATE_CHAT_VOICE_REAL_CONTROLS_AND_PROVIDER_GATE_OK');
    // Exercise loading of separate JS/CSS chunks without reloading the owner session.
    await page.evaluate(() => { location.hash = '/workflows'; });
    await page.getByRole('textbox', { name: 'Workflow name', exact: true }).waitFor();
    await page.evaluate(() => { location.hash = '/analytics'; });
    await page.getByRole('heading', { name: 'Cross-Platform Analytics', exact: true }).waitFor();
    await page.evaluate(() => { location.hash = '/settings'; });
    await page.getByRole('heading', { name: 'System Settings', exact: true }).waitFor();
    await page.getByRole('checkbox', {name:'Choose openai model automatically', exact:true}).uncheck();
    await page.getByLabel('openai model', { exact: true }).fill('gpt-4o-mini');
    await page.getByRole('button', { name: 'Save openai', exact: true }).click();
    await page.getByRole('status').filter({ hasText: 'Saved encrypted provider configuration' }).waitFor();
    await page.getByRole('checkbox', {name:'Choose gemini model automatically', exact:true}).uncheck();
    const fakeKey = 'synthetic-browser-key-not-a-real-provider-secret';
    await page.getByLabel('gemini replacement API key', { exact: true }).fill(fakeKey);
    await page.getByRole('button', { name: 'Save gemini', exact: true }).click();
    await page.getByRole('button', { name: 'Remove gemini credentials', exact: true }).waitFor();
    await page.waitForFunction(() => document.querySelector('input[type="password"]')?.value === '');
    const response = await page.request.get(new URL('/api/settings/ai-providers', process.env.JAVO_SMOKE_URL).href, {
      headers: { Authorization: 'Bearer ' + process.env.JAVO_OWNER_ACCESS_TOKEN },
    });
    assert.equal(response.status(), 200);
    assert(!(await response.text()).includes(fakeKey), 'Provider metadata leaked credential');
    assert(!(await page.evaluate(() => JSON.stringify(localStorage))).includes(fakeKey), 'Browser persisted a plaintext key');
    const fs = require('node:fs');
    assert(!fs.readFileSync(process.env.JAVO_PROVIDER_CONFIG_PATH).includes(Buffer.from(fakeKey)));
    await page.reload();
    await page.getByLabel('Owner access token').fill(process.env.JAVO_OWNER_ACCESS_TOKEN);
    await page.getByRole('button', { name: 'Connect / retry' }).click();
    await page.getByRole('checkbox', {name:'Choose openai model automatically', exact:true}).uncheck();
    await page.getByLabel('openai model', { exact: true }).waitFor();
    assert.equal(await page.getByLabel('openai model', { exact: true }).inputValue(), 'gpt-4o-mini');
    assert.equal(await page.getByLabel('gemini replacement API key', { exact: true }).inputValue(), '');
    await page.getByRole('button', { name: 'Remove gemini credentials', exact: true }).click();
    await page.getByRole('status').filter({ hasText: 'Saved credentials removed' }).waitFor();
    assert.equal(await page.getByLabel('Enable gemini', { exact: true }).isChecked(), false);
    console.log('PROVIDER_ENCRYPTED_SAVE_RELOAD_REDACTION_REMOVE_OK');
    await page.evaluate(() => { location.hash = '/security'; });
    await page.getByRole('heading', {name:'Security & Privacy Firewall', exact:true}).waitFor();
    await page.getByText('No saved device pairing records.',{exact:true}).waitFor();
    assert.equal(await page.getByText('Pixel 9 Pro (Javo Companion)',{exact:true}).count(),0);
    const ownerHeaders = {Authorization:'Bearer '+process.env.JAVO_OWNER_ACCESS_TOKEN};
    const paired = await page.request.post(new URL('/api/devices/pair', process.env.JAVO_SMOKE_URL).href, {
      headers: ownerHeaders, data:{device_name:'Disposable smoke device'},
    });
    assert.equal(paired.status(),201);
    const {code}=await paired.json();
    const confirmed = await page.request.post(new URL('/api/devices/pair/'+code+'/confirm',process.env.JAVO_SMOKE_URL).href,{
      headers: ownerHeaders, data:{},
    });
    assert.equal(confirmed.status(),201);
    await page.evaluate(() => { location.hash = '/skills'; });
    await page.getByRole('heading',{name:'Core skills',exact:true}).waitFor();
    await page.getByRole('heading',{name:'Social Caption Optimizer',exact:true}).waitFor();
    assert.equal(await page.getByRole('button',{name:'Promote to Verified',exact:true}).count(),0);
    await page.evaluate(() => { location.hash = '/security'; });
    await page.getByText('Disposable smoke device',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Remove device record',exact:true}).click();
    await page.getByRole('button',{name:'Confirm action',exact:true}).click();
    await page.getByText('No saved device pairing records.',{exact:true}).waitFor();
    await page.evaluate(() => { location.hash = '/analytics'; });
    await page.getByText('No recorded metrics for this period.',{exact:true}).waitFor();
    assert.equal(await page.getByText('Total Impressions',{exact:true}).count(),0);
    await page.evaluate(() => { location.hash = '/github'; });
    await page.getByRole('link',{name:'Open private source repository',exact:true}).waitFor();
    assert.equal(await page.getByRole('button',{name:'Check All Releases',exact:true}).count(),0);
    console.log('REAL_DEVICE_RECORDS_SKILL_MANIFESTS_ANALYTICS_AND_RELEASES_OK');
    assert.deepEqual(errors, [], 'Browser JavaScript errors');
    console.log('DASHBOARD_BROWSER_FLOW_OK');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
