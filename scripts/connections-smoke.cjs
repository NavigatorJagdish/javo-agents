// Real UI and runtime. Official HTTPS responses are injected by the isolated
// source harness only. No real keys, bot messages, logins or posts are used.
const {chromium}=require(process.env.JAVO_PLAYWRIGHT_MODULE||'playwright-core');
const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.JAVO_CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1360,height:900}}),errors=[],writes=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(r.method()==='POST')writes.push(r.url());});
    await page.addInitScript(()=>{window.__spoken=[];window.speechSynthesis.speak=u=>window.__spoken.push(u.text);window.speechSynthesis.cancel=()=>{};});
    await page.goto(process.env.JAVO_SMOKE_URL);
    await page.getByLabel('Owner access token').fill(process.env.JAVO_OWNER_ACCESS_TOKEN);
    await page.getByRole('button',{name:'Connect / retry',exact:true}).click();
    await page.getByRole('heading',{name:'Local runtime',exact:true}).waitFor();
    await page.evaluate(()=>location.hash='/settings');
    await page.getByLabel('openai replacement API key',{exact:true}).fill('synthetic-ui-key');
    await page.getByRole('checkbox',{name:'Enable openai',exact:true}).check();
    await page.getByRole('button',{name:'Save openai',exact:true}).click();
    await page.getByRole('button',{name:'Remove openai credentials',exact:true}).waitFor();
    await page.getByRole('button',{name:'Test openai API connection',exact:true}).click();
    await page.getByRole('status').filter({hasText:/API key accepted; selected model is listed/}).waitFor();
    await page.getByRole('checkbox',{name:'I enable cloud API requests within my saved usage limits.'}).check();
    await page.getByLabel('daily API budget').fill('1');await page.getByLabel('monthly API budget').fill('5');
    await page.getByRole('button',{name:'Save API activation and limits',exact:true}).click();
    await page.getByText(/API activation and limits saved/).waitFor();
    await page.evaluate(()=>location.hash='/chat');
    await page.getByRole('heading',{name:'Javo',exact:true}).waitFor();
    await page.getByLabel('Companion language').selectOption('en');
    await page.getByRole('option',{name:'Auto · gpt-6-luna',exact:true}).waitFor({state:'attached'});
    await page.getByLabel('Companion message').fill('hello ordinary chat');
    await page.getByRole('button',{name:'Send',exact:true}).click();
    const answer='Fixture Javo reply: hello ordinary chat; prior turns: 0';
    await page.getByText(answer,{exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>window.__spoken.length),0,'Normal chat autoplayed');
    assert.equal(await page.getByRole('heading',{name:'Voice studio',exact:true}).count(),0);
    const before=writes.length;
    await page.getByLabel('Companion message').fill('read the last reply aloud');
    await page.getByRole('button',{name:'Send',exact:true}).click();
    await page.getByText(/Reading the last reply/).waitFor();
    assert.equal(writes.length,before,'Read-aloud request sent a model/TTS POST');
    assert.deepEqual(await page.evaluate(()=>window.__spoken),[answer]);
    let wave=Buffer.alloc(44+3200);wave.write('RIFF');wave.writeUInt32LE(wave.length-8,4);wave.write('WAVE',8);wave.write('fmt ',12);wave.writeUInt32LE(16,16);wave.writeUInt16LE(1,20);wave.writeUInt16LE(1,22);wave.writeUInt32LE(16000,24);wave.writeUInt32LE(32000,28);wave.writeUInt16LE(2,32);wave.writeUInt16LE(16,34);wave.write('data',36);wave.writeUInt32LE(3200,40);
    await page.route('**/api/voice/tts',route=>{assert.equal(route.request().postDataJSON().text,answer);return route.fulfill({contentType:'audio/wav',body:wave});});
    await page.getByLabel('Companion message').fill('convert the last reply to audio');
    await page.getByRole('button',{name:'Send',exact:true}).click();
    await page.getByLabel('Generated reply audio').waitFor();
    await page.getByRole('link',{name:'Download reply WAV',exact:true}).waitFor();
    assert.equal(writes.filter(url=>url.endsWith('/api/voice/tts')).length,1);
    await page.getByRole('button',{name:'Voice',exact:true}).click();
    await page.getByText(answer,{exact:true}).waitFor();
    await page.getByRole('button',{name:'Start voice chat',exact:true}).waitFor();
    assert.equal(await page.getByRole('heading',{name:'Voice studio',exact:true}).count(),0);
    await page.getByRole('button',{name:'Voice',exact:true}).click();
    await page.getByRole('button',{name:'API setup',exact:true}).click();
    await page.getByLabel('Gemini API key',{exact:true}).fill('synthetic-Gemini-test-key-for-browser');
    await page.getByRole('checkbox',{name:/My Gemini project/}).check();
    await page.getByRole('button',{name:'Save and enable Gemini test',exact:true}).click();
    await page.getByText(/Gemini test mode saved/).waitFor();
    await page.getByLabel('Companion message').fill('hello free tier');
    await page.getByRole('button',{name:'Send',exact:true}).click();
    await page.getByText('Fixture Gemini reply: hello free tier',{exact:true}).waitFor();
    await page.evaluate(()=>{
      // Synthetic browser recognition produces one voice turn in the same conversation.
      window.SpeechRecognition=class {
        start(){queueMicrotask(()=>{
          this.onresult?.({results:[{isFinal:true,0:{transcript:'voice follow-up'}}]});
          this.onend?.();
        });}
        abort(){this.onend?.();}
      };
    });
    await page.getByRole('button',{name:'Voice',exact:true}).click();
    await page.getByLabel('Voice chat recognition').selectOption('browser');
    await page.getByRole('checkbox',{name:/Allow browser recognition/}).check();
    await page.getByRole('button',{name:'Start voice chat',exact:true}).click();
    await page.getByText('Fixture Gemini reply: voice follow-up',{exact:true}).waitFor();
    await page.getByText('Fixture Gemini reply: hello free tier',{exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>window.__spoken.at(-1)),'Fixture Gemini reply: voice follow-up');
    assert.equal(new URL(page.url()).hash,'#/');
    await page.evaluate(()=>location.hash='/voice-studio');
    await page.getByRole('heading',{name:'Voice studio',exact:true}).waitFor();
    assert.equal(await page.getByLabel('Companion message').count(),0);
    await page.evaluate(()=>location.hash='/telegram');
    await page.getByLabel('Telegram bot token').fill('123456:'+('a'.repeat(32)));
    await page.getByRole('checkbox',{name:'Enable private bot chat and long polling'}).check();
    await page.getByRole('button',{name:'Verify token and save connection',exact:true}).click();
    await page.getByText('Bot: @synthetic_javo_bot',{exact:true}).waitFor();
    assert.equal(await page.getByLabel('Telegram bot token').inputValue(),'');
    await page.getByRole('button',{name:'Generate pairing command',exact:true}).click();
    await page.locator('code').filter({hasText:/^\/pair /}).waitFor();
    await page.evaluate(()=>location.hash='/accounts');
    await page.getByText('Official API developer app setup',{exact:true}).click();
    for(const platform of ['facebook','instagram','youtube']){
      await page.getByLabel(platform+' client ID',{exact:true}).fill(platform==='youtube'?'synthetic-google-client':'12345');
      await page.getByLabel(platform+' client secret',{exact:true}).fill('synthetic-app-secret');
      await page.getByLabel(platform+' callback URL',{exact:true}).fill('http://127.0.0.1:8000/oauth/return');
      await page.getByRole('button',{name:'Save '+platform+' developer app',exact:true}).click();
      await page.waitForFunction(label=>document.querySelector('[aria-label="'+label+'"]')?.value==='',platform+' client secret');
      await page.getByRole('button',{name:'Add account record',exact:true}).click();
      const dialog=page.getByRole('dialog');
      await dialog.getByLabel('Platform',{exact:true}).selectOption(platform);
      await dialog.getByLabel('Account handle',{exact:true}).fill('synthetic-'+platform);
      await dialog.getByRole('button',{name:'Save account',exact:true}).click();
      await dialog.waitFor({state:'hidden'});
      const card=page.locator('article,section,div').filter({has:page.getByText('synthetic-'+platform,{exact:true})}).filter({has:page.getByRole('button',{name:'Connect official API',exact:true})}).last();
      await card.getByRole('button',{name:'Connect official API',exact:true}).click();
      await page.getByLabel('Remote platform account ID').fill({facebook:'12345',instagram:'@SYNTHETIC_IG',youtube:'UC_SYNTHETIC'}[platform]);
      await page.getByText('Use an existing official access token',{exact:true}).click();
      await page.getByLabel('Social platform access token').fill(platform==='youtube'?'synthetic-google-token':'synthetic-user-token');
      await page.getByRole('button',{name:'Verify and connect API token',exact:true}).click();
      await page.getByText('Remote identity and publishing permissions verified. Credentials saved encrypted.',{exact:true}).waitFor();
      assert.equal(await page.getByLabel('Social platform access token').inputValue(),'');
      await page.getByRole('dialog').getByRole('button',{name:'Close modal',exact:true}).click();
    }
    assert(!(await page.evaluate(()=>JSON.stringify(localStorage))).includes('synthetic-ui-key'));
    assert(!fs.readFileSync(process.env.JAVO_PROVIDER_CONFIG_PATH).includes(Buffer.from('synthetic-ui-key')));
    await page.setViewportSize({width:390,height:844});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false,'Mobile overflow');
    assert.deepEqual(errors,[]);
    console.log('DASHBOARD_GEMINI_FREE_TEXT_VOICE_TELEGRAM_THREE_SOCIAL_API_UI_OK');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
