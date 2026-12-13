// Run the portable launcher itself with a disposable profile and no Python on PATH.
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { chromium } = require(process.env.JAVO_PLAYWRIGHT_MODULE || 'playwright-core');

async function waitFor(read, timeout, message) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const result = read();
    if (result) return result;
    await delay(200);
  }
  throw new Error(message);
}

(async () => {
  assert.equal(process.platform, 'win32');
  assert(process.argv[2], 'Pass the Javo portable executable.');
  const exe = path.resolve(process.argv[2]);
  assert(fs.statSync(exe).isFile(), 'Portable executable is missing.');
  const tempRoot = fs.realpathSync(os.tmpdir());
  const testRoot = fs.mkdtempSync(path.join(tempRoot, 'javo-portable-qa-'));
  const profile = path.join(testRoot, 'profile');
  const temp = path.join(testRoot, 'temp');
  fs.mkdirSync(profile);
  fs.mkdirSync(temp);
  const system32 = path.join(process.env.SystemRoot, 'System32');
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => {
    const key = name.toUpperCase();
    return !key.startsWith('JAVO_') && !['PATH', 'TEMP', 'TMP'].includes(key);
  }));
  Object.assign(env, { JAVO_USER_DATA_DIR: profile, TEMP: temp, TMP: temp, PATH: system32 });
  const child = spawn(exe, ['--remote-debugging-port=0', '--remote-debugging-address=127.0.0.1'],
    { cwd: testRoot, env, windowsHide: true, stdio: 'ignore' });
  let launchError;
  child.on('error', error => { launchError = error; });
  let browser;
  let completed = false;
  try {
    const marker = path.join(profile, 'DevToolsActivePort');
    const port = await waitFor(() => {
      if (launchError) throw launchError;
      assert.equal(child.exitCode, null, 'The portable launcher quit before starting Javo.');
      if (!fs.existsSync(marker)) return;
      const [portText] = fs.readFileSync(marker, 'utf8').split(/\r?\n/);
      const value = Number(portText);
      if (Number.isInteger(value) && value > 0 && value <= 65535) return value;
    }, 90000, 'The portable launcher did not start its isolated Electron window.');
    browser = await chromium.connectOverCDP('http://127.0.0.1:' + port, { timeout: 20000 });
    const context = browser.contexts()[0];
    const page = context.pages()[0] || await context.waitForEvent('page', { timeout: 20000 });
    await page.getByRole('heading', { name: 'Local runtime', exact: true }).waitFor({ timeout: 30000 });
    const state = await page.evaluate(() => window.javoDesktop.getRuntimeStatus());
    assert.equal(state.running, true, state.lastError || 'Portable runtime is not ready.');
    assert(Number.isInteger(state.pid) && state.pid > 0, 'Portable runtime PID is missing.');
    const session = await browser.newBrowserCDPSession();
    await session.send('Browser.close').catch(error => {
      if (browser.isConnected()) throw error;
    });
    await waitFor(() => child.exitCode !== null, 12000, 'The portable launcher did not quit.');
    assert.equal(child.exitCode, 0, 'The portable launcher quit with an error.');
    assert.throws(() => process.kill(state.pid, 0), { code: 'ESRCH' },
      'The portable launcher left the bundled runtime running.');
    completed = true;
    console.log('WINDOWS_PORTABLE_LAUNCH_AND_SHUTDOWN_OK');
  } finally {
    if (browser?.isConnected()) await browser.close().catch(() => {});
    if (child.pid && child.exitCode === null) {
      spawnSync(path.join(system32, 'taskkill.exe'), ['/PID', String(child.pid), '/T', '/F'],
        { windowsHide: true, stdio: 'ignore' });
    }
    const resolved = fs.realpathSync(testRoot);
    assert.equal(path.dirname(resolved), tempRoot);
    assert(path.basename(resolved).startsWith('javo-portable-qa-'));
    if (completed) fs.rmSync(resolved, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
