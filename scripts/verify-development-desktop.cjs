// Actual development Electron plus venv runtime, using only a generated profile.
const { _electron } = require(process.env.JAVO_PLAYWRIGHT_MODULE || 'playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

(async () => {
  const root = path.resolve(__dirname, '..');
  const tempRoot = fs.realpathSync(os.tmpdir());
  const inherited = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('JAVO_') && name !== 'ELECTRON_RUN_AS_NODE'));
  const n8nSettings = {};
  const testN8n = process.env.JAVO_VERIFY_N8N === '1';
  const testSchedule = process.env.JAVO_VERIFY_N8N_SCHEDULE === '1';
  if (testN8n || testSchedule) {
    for (const key of ['JAVO_N8N_INSTALL_DIR', 'JAVO_N8N_NODE_EXECUTABLE']) {
      assert(path.isAbsolute(process.env[key] || ''), `Provide an absolute ${key} for local n8n acceptance`);
      n8nSettings[key] = process.env[key];
    }
  }
  const profile = fs.mkdtempSync(path.join(tempRoot, 'javo-development-'));
  const env = {...inherited, ...n8nSettings, JAVO_USER_DATA_DIR: profile};
  const failures = [];
  let app;
  let base;
  try {
    app = await _electron.launch({
      executablePath: require(path.join(root, 'apps/windows/node_modules/electron')),
      args: [path.join(root, 'apps/windows')], env, timeout: 60000,
    });
    const page = await app.firstWindow({timeout: 60000});
    await page.getByRole('heading', {name:'Local runtime',exact:true}).waitFor({timeout:30000});
    const state = await page.evaluate(() => window.javoDesktop.getRuntimeStatus());
    assert.equal(state.running, true, state.lastError || 'Runtime was not ready');
    assert.equal(state.paused, true);
    base = state.baseUrl;
    await page.getByRole('button',{name:'AI Team',exact:true}).click();
    await page.getByRole('button',{name:'Inspect Budget Guardian',exact:true}).waitFor();
    await page.getByRole('button',{name:'Goals',exact:true}).click();
    await page.getByText('No saved goals on this page. Create a goal to begin tracking.').waitFor();
    await page.getByRole('button',{name:'Accounts',exact:true}).click();
    await page.getByText('No saved accounts on this page. Add a record to save your brand rules.').waitFor();
    await page.getByRole('button',{name:'Workflows',exact:true}).click();
    await page.getByRole('heading',{name:'Workflows',exact:true}).waitFor();
    await page.getByRole('button',{name:'Use caption draft template',exact:true}).waitFor();
    if (testN8n || testSchedule) {
      await page.getByRole('button', {name:'New n8n workflow',exact:true}).click();
      await page.getByText(/Local n8n .* runner ready/).waitFor();
      await page.getByLabel('Workflow name', {exact:true}).fill('Desktop n8n acceptance');
      await page.getByLabel('Node configuration (JSON)', {exact:true}).fill(JSON.stringify({
        fields: {approved:false, title:'Built Electron n8n draft', priority:3},
      }));
      await page.getByRole('button', {name:'Save workflow',exact:true}).click();
      await page.getByText('Saved revision 1', {exact:true}).waitFor();
    }
    if (testSchedule) {
      const first = new Date(Date.now() + 3600000);
      const local = new Date(first.getTime() - first.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
      await page.getByLabel('First run (local time)', {exact:true}).fill(local);
      await page.getByLabel('Scheduled inputs (JSON)', {exact:true}).fill('{"channel":"desktop schedule"}');
      await page.getByRole('button', {name:'Review schedule',exact:true}).click();
      await page.getByRole('heading', {name:'Review n8n schedule',exact:true}).waitFor();
      await page.getByRole('button', {name:'Arm reviewed schedule',exact:true}).click();
      await page.getByText('Armed · Revision 1 · Once', {exact:true}).waitFor();
      await page.getByRole('button', {name:'Disarm schedule',exact:true}).click();
      await page.getByText('Disarmed · Revision 1 · Once', {exact:true}).waitFor();
      await page.getByRole('button', {name:'Automation',exact:true}).click();
      await page.getByRole('heading', {name:'Local n8n schedules',exact:true}).waitFor();
      await page.getByText('Disarmed · Revision 1 · Once', {exact:true}).waitFor();
      console.log('DEVELOPMENT_ELECTRON_N8N_SCHEDULE_REVIEW_DISARM_OK');
    }
    if (testN8n) {
      if (testSchedule) {
        await page.getByRole('button', {name:'Workflows',exact:true}).click();
        await page.getByLabel('Saved workflow', {exact:true}).selectOption({label:'Desktop n8n acceptance · revision 1'});
        await page.getByRole('button', {name:'Open saved workflow',exact:true}).click();
      }
      await page.getByRole('button', {name:'Autopilot: OFF',exact:true}).click();
      await page.getByRole('button', {name:'Review manual run',exact:true}).click();
      await page.getByLabel('Trigger data (JSON)', {exact:true}).fill('{"channel":"desktop"}');
      await page.getByRole('button', {name:'Confirm manual run',exact:true}).click();
      await page.getByText('Run: completed · revision 1', {exact:true}).waitFor({timeout:310000});
      await page.getByText('Chosen branch: false', {exact:true}).waitFor();
      const result = JSON.parse(await page.locator('pre').filter({hasText:'Held for edits'}).innerText());
      assert.deepEqual(result, {
        channel:'desktop', approved:false, title:'Built Electron n8n draft', priority:3, stage:'Held for edits',
      });
      console.log('DEVELOPMENT_ELECTRON_BUILT_DASHBOARD_REAL_N8N_RESULT_OK');
    }
    await page.getByRole('button',{name:'Settings',exact:true}).click();
    await page.getByText('Completed AI requests: 0',{exact:true}).waitFor();
    await app.close();
    app = null;
    await assert.rejects(
      fetch(base+'/auth/status', {signal:AbortSignal.timeout(3000)}),
      error => error.cause?.code === 'ECONNREFUSED',
    );
  } catch (error) {
    failures.push(error);
  } finally {
    try {
      if (app) await app.close();
    } catch (error) {
      failures.push(error);
    }
    try {
      // Never recurse into a supplied/owner profile or a symlink.
      assert.equal(path.dirname(fs.realpathSync(profile)), tempRoot);
      assert(/^javo-development-/.test(path.basename(profile)));
      assert.equal(fs.lstatSync(profile).isSymbolicLink(), false);
      await fs.promises.rm(profile, {recursive:true, force:true, maxRetries:10, retryDelay:200});
    } catch (error) {
      failures.push(error);
    }
  }
  if (failures.length) throw new AggregateError(failures, 'Development desktop verification failed');
  console.log('DEVELOPMENT_ELECTRON_VENV_START_PAGES_QUIT_NO_ORPHAN_OK');
})().catch(error=>{ console.error(error); process.exit(1); });
