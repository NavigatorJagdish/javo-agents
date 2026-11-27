// Fresh profile, actual browser actions, real workers and saved receipts.
// The text provider is a demo fixture. This scenario does not render media.
const { chromium } = require(process.env.JAVO_PLAYWRIGHT_MODULE || 'playwright-core');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.JAVO_CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true,
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 980 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const click = (name, scope = page) => scope.getByRole('button', {name, exact:true}).click();
    const visible = (text, scope = page) => scope.getByText(text, {exact:true}).waitFor();
    const base = new URL(process.env.JAVO_SMOKE_URL).origin;
    await page.goto(base+'/dashboard/');
    await page.getByLabel('Owner access token').fill(process.env.JAVO_OWNER_ACCESS_TOKEN);
    await click('Connect / retry');
    await click('API setup');
    await click('OpenAI API');
    await page.getByLabel('openai replacement API key').fill('synthetic-first-client-demo');
    await click('Save openai');
    await page.getByText(/Saved gpt-6-luna from this key’s model list/).waitFor();
    await page.getByRole('checkbox', {name:'I enable cloud API requests within my saved usage limits.'}).check();
    await page.getByLabel('daily API budget').fill('1');
    await page.getByLabel('monthly API budget').fill('2');
    await click('Save API activation and limits');
    await visible('API activation and limits saved. Send a short chat message to test generation.');
    await click('API setup');
    await page.getByLabel('Companion message').fill('Write a short caption for a local tea brand.');
    await click('Send');
    await visible('Fixture Javo reply: Write a short caption for a local tea brand.; prior turns: 0');
    await page.setViewportSize({width:390,height:844});
    await click('Autopilot: OFF');
    await page.getByRole('button', {name:'Autopilot: ON', exact:true}).waitFor();
    await page.setViewportSize({width:1400,height:980});

    await click('Goals');
    await click('New Goal');
    await page.getByLabel('Goal title').fill('Tea campaign review');
    await page.getByLabel('Goal description').fill('Prepare and review the first tea campaign.');
    await page.getByLabel('Metric name').fill('Reviewed creative assets');
    await page.getByLabel('Metric unit').fill('assets');
    await page.getByLabel('Baseline',{exact:true}).fill('0');
    await page.getByLabel('Target',{exact:true}).fill('2');
    await page.getByLabel('Baseline source').fill('First-client test campaign');
    await click('Save goal');
    await page.getByRole('heading', {name:'Tea campaign review', exact:true}).waitFor();
    await click('AI Team');
    await page.getByText(/30 roles with runnable tasks/).waitFor();
    const registry = await page.request.get(base+'/api/agents/', {
      headers: {Authorization:'Bearer '+process.env.JAVO_OWNER_ACCESS_TOKEN},
    });
    assert.equal(registry.status(), 200);
    const roles = await registry.json();
    assert.equal(roles.length, 30);
    assert.equal(roles.filter(role => role.draft_label).length, 28);
    const instructions = new Set();
    for (const role of roles) {
      await click('Inspect '+role.name);
      const dialog = page.getByRole('dialog');
      const brief = 'a tea campaign, role '+role.agent_key;
      if (role.draft_label) {
        await dialog.getByLabel('Task brief').fill(brief);
      } else if (role.agent_key === 'goal_persistence') {
        await dialog.getByLabel('Saved goal').selectOption({label:'Tea campaign review'});
      }
      const queued = page.waitForResponse(response => response.url().includes('/api/agents/') &&
        response.url().endsWith('/run') && response.request().method()==='POST');
      await click(role.draft_label ? 'Queue '+role.draft_label.toLowerCase() : 'Queue saved summary', dialog);
      const response = await queued;
      assert.equal(response.status(), 202, role.agent_key+' '+await response.text());
      const receipt = await response.json();
      const section = dialog.getByRole('region', {name:'Execution '+receipt.execution_id, exact:true});
      await section.getByText(/^Execution: (completed|failed|cancelled)$/).waitFor({timeout:25000});
      assert.equal(await section.getByText('Execution: completed', {exact:true}).count(), 1,
        role.agent_key+': '+await section.innerText());
      await section.getByText('View saved result', {exact:true}).click();
      if (role.draft_label) {
        const output = await section.getByText('Demo report for '+brief, {exact:false}).innerText();
        instructions.add(output.split('Role instruction: ')[1]);
      } else if (role.agent_key==='goal_persistence') {
        await section.getByRole('heading', {name:'Tea campaign review', exact:true}).waitFor();
      } else {
        await section.getByText(/Completed AI requests: \d+/).waitFor();
      }
      await click('Close modal', dialog);
    }
    assert.equal(instructions.size, 28, 'Each report must receive a distinct role instruction');
    console.log('FIRST_CLIENT_ALL_30_REPORTS_SAVED_AND_READABLE_OK (28 demo provider reports and 2 real local summaries)');

    await click('Workflows');
    await click('Use image and video briefs');
    await click('Save workflow');
    await visible('Saved revision 1');
    await click('Review manual run');
    await page.getByLabel('Trigger data (JSON)', {exact:true}).fill(
      JSON.stringify({brief:'Create an original close-up and matching three-second clip for a local tea brand.'}),
    );
    await click('Confirm manual run');
    await visible('Run: waiting_approval · revision 1');
    await page.getByRole('link', {name:'Open saved checkpoint in Review inbox', exact:true}).click();
    await click('Review checkpoint Image and short video briefs');
    await visible('Demo video brief: track slowly toward the same amber tea as steam rises.');
    await click('Approve checkpoint continuation');
    await page.getByText(/Continuation queued/).waitFor();
    async function openMediaWorkflow() {
      await click('Workflows');
      await page.getByLabel('Saved workflow',{exact:true}).selectOption({label:'Image and short video briefs · revision 1'});
      await click('Open saved workflow');
    }
    await openMediaWorkflow();
    await visible('Run: completed · revision 1');
    const image = 'Demo image brief: amber tea in a ceramic cup, window light, close-up.';
    const video = 'Demo video brief: track slowly toward the same amber tea as steam rises.';
    const imageResult=page.locator('pre').filter({hasText:image}).locator('..');
    await click('Use as image brief', imageResult);
    await page.getByRole('heading', {name:'Creation studio', exact:true}).waitFor();
    assert.equal(await page.getByLabel('Generation prompt',{exact:true}).inputValue(), image);
    assert.equal(await page.getByLabel('Generation kind').inputValue(), 'image');
    assert(await page.getByRole('button', {name:'Review generation', exact:true}).isDisabled());
    await click('Check selected generation setup');
    await visible('Local generation is disabled. Enable reviewed submissions and save your creation setup.');
    await openMediaWorkflow();
    await visible('Run: completed · revision 1');
    const videoResult=page.locator('pre').filter({hasText:video}).locator('..').filter({
      has:page.getByRole('button',{name:'Use as video brief',exact:true}),
    });
    await click('Use as video brief', videoResult);
    await page.getByRole('heading', {name:'Creation studio', exact:true}).waitFor();
    assert.equal(await page.getByLabel('Generation prompt',{exact:true}).inputValue(), video);
    assert.equal(await page.getByLabel('Generation kind').inputValue(), 'video');
    assert(await page.getByRole('button', {name:'Review generation', exact:true}).isDisabled());
    await visible('No saved generations.');
    assert.deepEqual(errors, []);
    console.log('FIRST_CLIENT_TWO_SPECIALISTS_APPROVAL_AND_BOTH_STUDIO_HANDOFFS_OK (renderer not configured)');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode=1; });
