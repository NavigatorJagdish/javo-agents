// Real packaged Electron/backend smoke. Requires Windows and an unpacked build.
const { _electron } = require(process.env.JAVO_PLAYWRIGHT_MODULE || 'playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

async function verifySavedGoal(page, create) {
  const title = 'Installer lifecycle test goal';
  await page.evaluate(() => { location.hash = '/goals'; });
  await page.getByRole('heading', { name: 'Goals', exact: true }).waitFor();
  if (create) {
    await page.getByRole('button', { name: 'New Goal', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Create goal', exact: true });
    for (const [label, value] of [
      ['Goal title', title], ['Metric name', 'Publish count'], ['Metric unit', 'posts'],
      ['Baseline', '0'], ['Target', '2'], ['Baseline source', 'Installer QA'],
    ]) {
      await dialog.getByLabel(label, { exact: true }).fill(value);
    }
    await dialog.getByRole('button', { name: 'Save goal', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
  }
  await page.getByLabel('Saved goals', { exact: true })
    .getByRole('button', { name: title }).waitFor();
}

(async () => {
  const exe = path.resolve(process.argv[2] || 'apps/windows/release/win-unpacked/Javo Agents.exe');
  assert(fs.existsSync(exe), 'Packaged desktop executable is missing');
  const packageDir=path.dirname(exe);
  for(const notice of ['LICENSE.electron.txt','LICENSES.chromium.html']) {
    const file=path.join(packageDir,notice);
    assert(fs.existsSync(file)&&fs.statSync(file).size>100,'Required upstream notice missing: '+notice);
  }
  assert.deepEqual(fs.readFileSync(path.join(packageDir,'resources/LICENSE.javo.txt')),
    fs.readFileSync(path.resolve('LICENSE')),'Packaged Javo notice must retain the original MIT file');
  const suppliedProfile = process.env.JAVO_SMOKE_PROFILE;
  const profile = suppliedProfile ? path.resolve(suppliedProfile)
    : fs.mkdtempSync(path.join(os.tmpdir(), 'javo-packaged-'));
  if (suppliedProfile) {
    assert(process.env.RUNNER_TEMP, 'Persistent QA profiles require the isolated CI runner');
    assert.equal(path.basename(profile), 'qa-profile');
    assert(/^javo-installer-[a-f0-9]{32}$/i.test(path.basename(path.dirname(profile))));
    assert.equal(path.relative(path.resolve(process.env.RUNNER_TEMP), path.dirname(path.dirname(profile))), '');
  }
  const expectedVersion = process.env.JAVO_SMOKE_EXPECT_VERSION;
  const expectProvider = suppliedProfile && process.env.JAVO_SMOKE_EXPECT_PROVIDER === '1';
  const preserveProvider = suppliedProfile && process.env.JAVO_SMOKE_PRESERVE_PROVIDER === '1';
  fs.mkdirSync(profile, { recursive: true });
  assert.equal(fs.lstatSync(profile).isSymbolicLink(), false, 'QA profiles must not link to owner data');
  const inherited = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('JAVO_')));
  const env = { ...inherited, JAVO_USER_DATA_DIR: profile,
    PATH: path.join(process.env.SystemRoot || 'C:/Windows', 'System32') };
  delete env.JAVO_DASHBOARD_URL;
  delete env.JAVO_PYTHON_PATH;
  let app;
  try {
    for (const restart of [false, true]) {
      app = await _electron.launch({ executablePath: exe, env, timeout: 60000 });
      if (expectedVersion) {
        assert.equal(await app.evaluate(({ app }) => app.getVersion()), expectedVersion);
      }
      const page = await app.firstWindow({ timeout: 60000 });
      await page.getByRole('heading', { name: 'Local runtime', exact: true }).waitFor({ timeout: 30000 });
      const state = await page.evaluate(() => window.javoDesktop.getRuntimeStatus());
      assert.equal(state.running, true, state.lastError || 'Backend is not ready');
      if (suppliedProfile) {
        await verifySavedGoal(page, !restart && !expectProvider);
      }
      await page.evaluate(() => { location.hash = '/settings'; });
      await page.getByText('Storage protection: windows-user', { exact: true }).waitFor();
      // A fresh Settings mount defaults to automatic model selection.
      await page.getByRole('checkbox', { name: 'Choose gemini model automatically', exact: true }).uncheck();
      await page.getByLabel('gemini model', { exact: true }).waitFor();
      if (restart || expectProvider) {
        assert.equal(state.paused, true);
        assert.equal(state.emergencyStopped, true, 'The saved emergency-stop state was lost');
        assert.equal(await page.getByLabel('gemini model', { exact: true }).inputValue(), 'packaged-owner-model');
        assert.equal(await page.getByLabel('gemini replacement API key', { exact: true }).inputValue(), '');
        if (expectProvider && !restart) console.log('PRESERVED_GOAL_AND_PROVIDER_DECRYPTION_OK');
        if (restart && !preserveProvider) {
          await page.getByRole('button', { name: 'Remove gemini credentials', exact: true }).click();
          await page.getByRole('status').filter({ hasText: 'Saved credentials removed' }).waitFor();
        }
      } else {
        await page.getByLabel('gemini model', { exact: true }).fill('packaged-owner-model');
        const fakeKey = 'synthetic-packaged-value-not-a-live-key';
        await page.getByLabel('gemini replacement API key', { exact: true }).fill(fakeKey);
        await page.getByRole('button', { name: 'Save gemini', exact: true }).click();
        await page.getByRole('status').filter({ hasText: 'Saved encrypted provider configuration' }).waitFor();
        assert(!fs.readFileSync(path.join(profile, 'runtime/provider-config.enc')).includes(Buffer.from(fakeKey)));
        assert(fs.existsSync(path.join(profile, 'runtime/provider-config.key.dpapi')));
        assert.equal(await page.evaluate(() => window.javoDesktop.resumeAgents()), true);
        assert.equal((await page.evaluate(() => window.javoDesktop.getRuntimeStatus())).paused, false);
        assert.equal(await page.evaluate(() => window.javoDesktop.pauseAgents()), true);
        assert.equal((await page.evaluate(() => window.javoDesktop.getRuntimeStatus())).paused, true);
        assert.equal(await page.evaluate(() => window.javoDesktop.emergencyStop()), true);
      }
      await app.close();
      app = null;
      // The app's awaited quit handler must not leave the backend behind.
      const deadline = Date.now() + 5000;
      let alive = true;
      while (alive && Date.now() < deadline) {
        try { process.kill(state.pid, 0); await new Promise(r => setTimeout(r, 100)); }
        catch (error) { if (error.code === 'ESRCH') alive = false; else throw error; }
      }
      assert.equal(alive, false, 'Packaged quit left an orphan runtime');
    }
    console.log('PACKAGED_DESKTOP_START_CONTROLS_RESTART_QUIT_OK (Python absent from child PATH)');
    console.log('PACKAGED_PROVIDER_WINDOWS_USER_PROTECTION_RESTART_OK');
  } finally {
    if (app) await app.close();
    // Only this script's fresh temporary profile is eligible for cleanup.
    if (!suppliedProfile) {
      const resolved = path.resolve(profile);
      assert.equal(path.dirname(resolved), path.resolve(os.tmpdir()));
      assert(path.basename(resolved).startsWith('javo-packaged-'));
      fs.rmSync(resolved, { recursive: true, force: true });
    }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
