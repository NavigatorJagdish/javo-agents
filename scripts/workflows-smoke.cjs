// Real built UI/database/worker. AI text comes from a labelled loopback fixture.
const { chromium } = require(process.env.JAVO_PLAYWRIGHT_MODULE || 'playwright-core');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.JAVO_CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const authenticate = async () => {
      await page.getByLabel('Owner access token').fill(process.env.JAVO_OWNER_ACCESS_TOKEN);
      await page.getByRole('button', { name: 'Connect / retry' }).click();
      await page.getByLabel('Owner access token').waitFor({ state: 'detached' });
    };
    await page.goto(process.env.JAVO_SMOKE_URL, { waitUntil: 'domcontentloaded' });
    await authenticate();
    await page.getByRole('button', { name: 'Workflows', exact: true }).click();
    await page.getByRole('heading', { name: 'Workflows', exact: true }).waitFor();
    await page.getByText(/Start with a template/).waitFor();
    await page.getByRole('button', { name: 'Use posting time and review', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Use caption draft template', exact: true }).click();
    if(process.env.JAVO_RUNTIME_EXE||process.env.JAVO_TEST_LEGACY_WORKFLOW){
      await page.locator('.react-flow__node').getByText('Draft caption',{exact:true}).click();
      await page.getByLabel('Node configuration (JSON)',{exact:true}).fill(JSON.stringify({prompt:'Draft synthetic local test text.',provider:'ollama',max_tokens:128}));
    }
    await page.getByLabel('Workflow name', { exact: true }).fill('Browser workflow evidence');
    await page.getByRole('button', { name: 'Save workflow', exact: true }).click();
    await page.getByText('Saved revision 1', { exact: true }).waitFor();
    const id = await page.getByLabel('Saved workflow', { exact: true }).inputValue();
    assert(id);
    await page.getByLabel('Connect from', { exact: true }).selectOption({ label: 'End' });
    await page.getByLabel('Connect to', { exact: true }).selectOption({ label: 'Manual start' });
    await page.getByRole('button', { name: 'Connect nodes', exact: true }).click();
    await page.getByText('That connection would create a cycle. Choose a later node.', { exact: true }).waitFor();
    assert.equal(await page.getByRole('button',{name:/Add publish/i}).count(),0);
    await page.getByRole('button', { name: 'Add delay', exact: false }).click();
    await page.getByRole('button', { name: 'Save workflow', exact: true }).click();
    await page.getByText('Saved revision 2', { exact: true }).waitFor();
    assert(await page.getByRole('button', { name: 'Review manual run', exact: true }).isDisabled());
    await page.getByLabel('Revision to restore', { exact: true }).selectOption('1');
    await page.getByRole('button', { name: 'Restore revision', exact: true }).click();
    await page.getByRole('button', { name: 'Confirm change', exact: true }).click();
    await page.getByText('Saved revision 3', { exact: true }).waitFor();
    await page.getByLabel('Workflow name', { exact: true }).fill('Accidental unsaved name');
    await page.getByRole('button', { name: 'Goals', exact: true }).click();
    await page.getByRole('heading', { name: 'Unsaved workflow edits', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Stay and keep editing', exact: true }).click();
    assert.equal(await page.getByLabel('Workflow name', { exact: true }).inputValue(), 'Accidental unsaved name');
    await page.getByRole('button', { name: 'Reload saved version', exact: true }).click();
    await page.getByRole('button', { name: 'Confirm change', exact: true }).click();
    await page.getByText('Saved revision 3', { exact: true }).waitFor();
    // Preserve a user's pending edit when a second session saves a newer revision.
    const base = new URL(process.env.JAVO_SMOKE_URL).origin;
    const headers = { Authorization: 'Bearer '+process.env.JAVO_OWNER_ACCESS_TOKEN };
    const remote = await (await page.request.get(base+'/api/workflows/'+id, { headers })).json();
    const { name, description, status, trigger_config, viewport, nodes, edges } = remote;
    const changed = await page.request.put(base+'/api/workflows/'+id, { headers, data: { name: 'Second session saved name', description, status, trigger_config, viewport, nodes, edges, expected_revision: remote.revision } });
    assert.equal(changed.status(), 200);
    await page.getByLabel('Workflow name', { exact: true }).fill('My unsaved local edit');
    await page.getByRole('button', { name: 'Save workflow', exact: true }).click();
    await page.getByText('This workflow changed elsewhere. Reload the saved version before overwriting it.', { exact: true }).waitFor();
    assert.equal(await page.getByLabel('Workflow name', { exact: true }).inputValue(), 'My unsaved local edit');
    await page.getByRole('button', { name: 'Save as new copy', exact: true }).click();
    await page.getByText('Saved revision 1', { exact: true }).waitFor();
    const copyId = await page.getByLabel('Saved workflow', { exact: true }).inputValue();
    assert.notEqual(copyId, id);
    const preserved = await (await page.request.get(base+'/api/workflows/'+id, { headers })).json();
    assert.equal(preserved.name, 'Second session saved name');
    await page.getByLabel('Saved workflow', { exact: true }).selectOption(id);
    await page.getByRole('button', { name: 'Open saved workflow', exact: true }).click();
    await page.getByText('Saved revision 4', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Review manual run', exact: true }).click();
    await page.getByRole('button', { name: 'Confirm manual run', exact: true }).click();
    await page.getByText('Run: queued · revision 4', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Cancel run', exact: true }).click();
    await page.getByText('Run: cancelled · revision 4', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Autopilot: OFF', exact: true }).click();
    await page.getByRole('button', { name: 'Autopilot: ON', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Review manual run', exact: true }).click();
    await page.getByRole('button', { name: 'Confirm manual run', exact: true }).click();
    await page.getByText('Run: completed · revision 4', { exact: true }).waitFor();
    await page.getByText('Synthetic saved workflow draft.', { exact: true }).waitFor();
    await page.reload();
    await authenticate();
    await page.getByLabel('Saved workflow', { exact: true }).selectOption(id);
    await page.getByRole('button', { name: 'Open saved workflow', exact: true }).click();
    await page.getByText('Run: completed · revision 4', { exact: true }).waitFor();
    await page.getByText('Synthetic saved workflow draft.', { exact: true }).waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForFunction(() => {
      const canvas = document.querySelector('.react-flow')?.getBoundingClientRect();
      const nodes = [...document.querySelectorAll('.react-flow__node')];
      return canvas && nodes.length === 3 && nodes.every(node => {
        const rect = node.getBoundingClientRect();
        return rect.left >= canvas.left && rect.right <= canvas.right && rect.top >= canvas.top && rect.bottom <= canvas.bottom;
      });
    });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'Workflow editor must fit a mobile viewport');
    if (process.env.JAVO_WORKFLOWS_SCREENSHOT) await page.screenshot({ path: process.env.JAVO_WORKFLOWS_SCREENSHOT, fullPage: true });
    // Native branching and an actual durable mid-run owner checkpoint.
    await page.setViewportSize({width:1400,height:1000});
    await page.getByRole('button',{name:'Use conditional review template',exact:true}).click();
    if(process.env.JAVO_RUNTIME_EXE||process.env.JAVO_TEST_LEGACY_WORKFLOW){
      await page.locator('.react-flow__node').getByText('Draft caption',{exact:true}).click();
      await page.getByLabel('Node configuration (JSON)',{exact:true}).fill(JSON.stringify({prompt:'Draft synthetic local test text.',provider:'ollama',max_tokens:128}));
    }
    await page.getByLabel('Workflow name',{exact:true}).fill('Browser conditional review');
    await page.getByRole('button',{name:'Save workflow',exact:true}).click();
    await page.getByText('Saved revision 1',{exact:true}).waitFor();
    const branchId=await page.getByLabel('Saved workflow',{exact:true}).inputValue();
    await page.getByRole('button',{name:'Review manual run',exact:true}).click();
    await page.getByRole('button',{name:'Confirm manual run',exact:true}).click();
    await page.getByText('Run: waiting_approval · revision 1',{exact:true}).waitFor();
    await page.getByRole('link',{name:'Open saved checkpoint in Review inbox',exact:true}).click();
    await page.getByRole('button',{name:'Review checkpoint Browser conditional review',exact:true}).click();
    await page.getByRole('heading',{name:'Review saved workflow checkpoint',exact:true}).waitFor();
    await page.getByText('Synthetic saved workflow draft.',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Approve checkpoint continuation',exact:true}).click();
    await page.getByText('Continuation queued. Completed steps will not replay. Inspect the actual run outcome in Workflows.',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Workflows',exact:true}).click();
    await page.getByLabel('Saved workflow',{exact:true}).selectOption(branchId);
    await page.getByRole('button',{name:'Open saved workflow',exact:true}).click();
    const outcomeDeadline=Date.now()+30000;
    let continued;
    do {
      continued=await(await page.request.get(base+'/api/workflows/'+branchId+'/executions',{headers})).json();
      assert(!continued.some(r=>r.status==='failed'||r.status==='cancelled'),'Continuation refused: '+JSON.stringify(continued.map(r=>({status:r.status,error:r.error,current_node_id:r.current_node_id}))));
      if(continued[0]?.status==='completed')break;
      await new Promise(resolve=>setTimeout(resolve,250));
    } while(Date.now()<outcomeDeadline);
    assert.equal(continued[0]?.status,'completed','Saved continuation status: '+continued[0]?.status);
    await page.getByText('Run: completed · revision 1',{exact:true}).waitFor();
    const actualRuns=await(await page.request.get(base+'/api/workflows/'+branchId+'/executions',{headers})).json();
    const events=actualRuns[0].execution_log.filter(e=>e.event==='completed');
    assert.equal(events.filter(e=>e.node_type==='ai_prompt').length,1,'Review continuation replayed the model call');
    assert.equal(events.filter(e=>e.node_type==='approval').length,1);
    assert.equal(events.find(e=>e.node_type==='condition').output.matched,true);
    await page.getByRole('button',{name:'Review manual run',exact:true}).click();
    await page.getByLabel('Trigger data (JSON)',{exact:true}).fill('{"generate":false}');
    const submitted=page.waitForResponse(response=>response.request().method()==='POST'&&response.url().endsWith('/api/workflows/'+branchId+'/execute'));
    await page.getByRole('button',{name:'Confirm manual run',exact:true}).click();
    const skipped=await(await submitted).json();
    await page.waitForFunction(async({base,id,token})=>{
      const response=await fetch(base+'/api/workflows/executions/'+id,{headers:{Authorization:'Bearer '+token}});
      return (await response.json()).status==='completed';
    },{base,id:skipped.id,token:process.env.JAVO_OWNER_ACCESS_TOKEN});
    const skippedRun=await(await page.request.get(base+'/api/workflows/executions/'+skipped.id,{headers})).json();
    assert.equal(skippedRun.execution_log.filter(e=>e.node_type==='ai_prompt'||e.node_type==='approval').length,0);
    await page.setViewportSize({width:390,height:844});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Conditional editor must fit mobile');
    assert.deepEqual(errors, []);
    console.log('WORKFLOW_SAVE_RELOAD_REVISION_CONFLICT_RESTORE_CYCLE_GUARD_QUEUE_CANCEL_LOCAL_RUN_OK');
    console.log('NATIVE_CONDITION_REVIEW_ACTUAL_DRAFT_CONTINUATION_NO_REPLAY_FALSE_BRANCH_SKIP_OK');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
