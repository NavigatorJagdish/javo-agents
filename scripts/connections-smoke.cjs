// Real UI and runtime. Official HTTPS responses are injected by the isolated
// source harness only. No real keys, bot messages, logins or posts are used.
const {chromium}=require(process.env.JAVO_PLAYWRIGHT_MODULE||'playwright-core');
const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.JAVO_CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1360,height:900}}),errors=[],writes=[];
    let engineReady=false;
    const localStatus=()=>({status:engineReady?'available':'installed',selected_model:'qwen2.5:0.5b',can_prepare:true,message:'Fixture local installation'});
    await page.route('**/api/chat/local-status',route=>route.fulfill({json:localStatus()}));
    await page.route('**/api/settings/ai-providers/ollama/check',route=>{engineReady=true;return route.fulfill({json:localStatus()});});
    await page.route('**/api/voice/capabilities',route=>route.fulfill({json:{speech_to_text:true,text_to_speech:true,voices:[],effects:[],emotions:[]}}));
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(r.method()==='POST')writes.push(r.url());});
    await page.addInitScript(()=>{window.__spoken=[];window.speechSynthesis.speak=u=>window.__spoken.push(u.text);window.speechSynthesis.cancel=()=>{};});
    await page.goto(process.env.JAVO_SMOKE_URL);
    await page.getByLabel('Owner access token').fill(process.env.JAVO_OWNER_ACCESS_TOKEN);
    await page.getByRole('button',{name:'Connect / retry',exact:true}).click();
    await page.getByRole('heading',{name:'Local runtime',exact:true}).waitFor();
    await page.getByRole('button',{name:'Prepare Local Ollama',exact:true}).waitFor();
    assert.equal(await page.locator('select[aria-label="Companion provider"] option[value="ollama"]').count(),0);
    await page.getByRole('button',{name:'Prepare Local Ollama',exact:true}).click();
    await page.locator('select[aria-label="Companion provider"] option[value="ollama"]').waitFor({state:'attached'});
    await page.getByRole('button',{name:'API setup',exact:true}).click();
    await page.getByRole('button',{name:'OpenAI API',exact:true}).click();
    assert.equal(await page.getByRole('checkbox',{name:'Choose openai model automatically',exact:true}).isChecked(),true);
    await page.getByLabel('openai replacement API key',{exact:true}).fill('synthetic-ui-key');
    await page.getByRole('button',{name:'Save openai',exact:true}).click();
    await page.getByText(/Saved gpt-6-luna from this key/).waitFor();
    await page.getByRole('button',{name:'Remove openai credentials',exact:true}).waitFor();
    await page.getByRole('button',{name:'Test openai API connection',exact:true}).click();
    await page.getByRole('status').filter({hasText:/API key accepted; selected model is listed/}).waitFor();
    await page.getByRole('checkbox',{name:'I enable cloud API requests within my saved usage limits.'}).check();
    await page.getByLabel('daily API budget').fill('1');await page.getByLabel('monthly API budget').fill('5');
    await page.getByRole('button',{name:'Save API activation and limits',exact:true}).click();
    await page.getByText(/API activation and limits saved/).waitFor();
    await page.getByRole('button',{name:'API setup',exact:true}).click();
    await page.evaluate(()=>location.hash='/chat');
    await page.waitForFunction(()=>location.hash==='#/');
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
    await page.getByRole('button',{name:'Record a message',exact:true}).waitFor();
    assert.equal(await page.getByRole('heading',{name:'Voice studio',exact:true}).count(),0);
    await page.getByRole('button',{name:'Voice',exact:true}).click();
    await page.getByRole('button',{name:'API setup',exact:true}).click();
    await page.getByRole('button',{name:'Gemini Free Tier',exact:true}).click();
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
    const turnsBefore = writes.filter(url=>url.endsWith('/api/chat/command')).length;
    await page.getByRole('button',{name:'Record a message',exact:true}).click();
    await page.getByText('Transcript ready to edit and send.',{exact:true}).waitFor();
    assert.equal(await page.getByLabel('Companion message').inputValue(),'voice follow-up');
    assert.equal(writes.filter(url=>url.endsWith('/api/chat/command')).length,turnsBefore);
    await page.getByLabel('Companion message').fill('edited voice follow-up');
    await page.getByRole('button',{name:'Send',exact:true}).click();
    await page.getByText('Fixture Gemini reply: edited voice follow-up',{exact:true}).waitFor();
    await page.getByText('Fixture Gemini reply: hello free tier',{exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>window.__spoken.at(-1)),'Fixture Gemini reply: edited voice follow-up');
    assert.equal(new URL(page.url()).hash,'#/');
    await page.getByLabel('Spoken reply').selectOption('gemini');
    await page.getByLabel('Gemini voice tone').selectOption('warm');
    await page.getByRole('checkbox',{name:/Send Gemini replies as text/}).check();
    await page.getByRole('checkbox',{name:'Review transcript before sending',exact:true}).uncheck();
    const speech = page.waitForResponse(response => response.url().endsWith('/api/voice/gemini-speech'));
    await page.getByRole('button',{name:'Record a message',exact:true}).click();
    const generated = await speech;
    assert.equal(generated.status(),200,await generated.text());
    assert.deepEqual(generated.request().postDataJSON(), {
      text:'Fixture Gemini reply: voice follow-up', tone:'warm', cloud_consent:true, billing_mode:'free-test',
    });
    await page.getByText(/Gemini voice ready/).waitFor();
    await page.getByLabel('Generated reply audio').waitFor();
    await page.waitForFunction(()=>document.querySelector('#workspace-reply-audio audio')?.readyState>=1);
    await page.getByRole('link',{name:'Download reply WAV',exact:true}).waitFor();
    await page.getByLabel('Companion message').fill('demo speech refusal');
    await page.getByRole('button',{name:'Send',exact:true}).click();
    await page.getByText('Fixture Gemini reply: demo speech refusal',{exact:true}).waitFor();
    await page.getByText(/Provider quota or rate limit reached/).waitFor();
    assert.equal(writes.filter(url=>url.endsWith('/api/voice/gemini-speech')).length,2);

    // Synthetic microphone frames verify pause detection, editable transcript and playback routing.
    await page.evaluate(()=>{
      window.__nativeAudioContext = window.AudioContext;
      window.__mockMicStops = 0;
      window.__mockMicStarts = 0;
      navigator.mediaDevices.getUserMedia = async () => {
        window.__mockMicStarts++;
        return {getTracks:()=>[{stop:()=>window.__mockMicStops++}]};
      };
      window.AudioContext = class {
        sampleRate = 16000;
        destination = {};
        async resume() {}
        async close() { this.state = 'closed'; }
        createMediaStreamSource() { return {connect(){},disconnect(){}}; }
        createGain() { return {gain:{value:1},connect(){},disconnect(){}}; }
        createScriptProcessor() {
          const processor = {connect(){},disconnect(){},onaudioprocess:null};
          window.__deliverMic = ()=>{
            for (let frame=0; frame<25 && processor.onaudioprocess; frame++) {
              const samples = new Float32Array(1024).fill(frame<4 ? 0.05 : 0);
              processor.onaudioprocess({inputBuffer:{getChannelData:()=>samples}});
            }
          };
          if (!window.__manualMic) queueMicrotask(window.__deliverMic);
          return processor;
        }
      };
    });
    await page.route('**/api/voice/transcribe',route=>route.fulfill({json:{text:'locally transcribed draft'}}));
    await page.unroute('**/api/voice/tts');
    await page.route('**/api/voice/tts',route=>{
      const body = route.request().postDataJSON();
      assert.equal(body.text,'Fixture Gemini reply: locally transcribed draft');
      assert.equal(body.conversation,true);
      assert.equal(body.emotion,'curious');
      return route.fulfill({contentType:'audio/wav',body:wave});
    });
    await page.getByLabel('Voice chat recognition').selectOption('local');
    await page.getByLabel('Spoken reply').selectOption('kokoro');
    await page.getByLabel('Local voice tone').selectOption('curious');
    await page.getByRole('checkbox',{name:'Review transcript before sending',exact:true}).check();
    await page.getByRole('button',{name:'Record a message',exact:true}).click();
    await page.getByText('Transcript ready to edit and send.',{exact:true}).waitFor();
    assert.equal(await page.getByLabel('Companion message').inputValue(),'locally transcribed draft');
    assert.equal(await page.evaluate(()=>window.__mockMicStops),1);
    await page.getByRole('button',{name:'Send',exact:true}).click();
    await page.getByText(/Local Kokoro voice ready/).waitFor();
    assert.equal(writes.filter(url=>url.endsWith('/api/voice/gemini-speech')).length,2);
    console.log('VOICE_PAUSE_DETECTION_TRANSCRIPT_REVIEW_AND_LOCAL_PLAYBACK_OK (synthetic microphone and WAV)');

    // Use a real Chromium audio graph and the production AudioWorklet for hands-free turns.
    await page.evaluate(()=>{
      window.AudioContext = window.__nativeAudioContext;
      navigator.mediaDevices.getUserMedia = async constraints => {
        window.__mockMicStarts++;
        if (!constraints.audio.echoCancellation) throw new Error('Echo cancellation was not requested');
        const context = new AudioContext({sampleRate:16000});
        await context.resume();
        const output = context.createMediaStreamDestination();
        const track = output.stream.getAudioTracks()[0];
        const stop = track.stop.bind(track);
        track.stop = () => { window.__mockMicStops++; stop(); void context.close(); };
        window.__speakIntoMic = (level=0.2, seconds=0.44) => {
          const oscillator = context.createOscillator(), gain = context.createGain();
          gain.gain.value = level;
          oscillator.connect(gain).connect(output);
          oscillator.start();
          oscillator.stop(context.currentTime + seconds);
        };
        return output.stream;
      };
    });
    let nextTranscript;
    await page.unroute('**/api/voice/transcribe');
    await page.route('**/api/voice/transcribe',route=>{
      assert.equal(new URL(route.request().url()).origin,new URL(process.env.JAVO_SMOKE_URL).origin);
      assert.match(route.request().postDataBuffer().toString('latin1'),/RIFF.*WAVE/s);
      return route.fulfill({json:{text:nextTranscript}});
    });
    const longWave = Buffer.alloc(44 + 6*32000);
    wave.copy(longWave, 0, 0, 44);
    longWave.writeUInt32LE(longWave.length-8,4);
    longWave.writeUInt32LE(longWave.length-44,40);
    for (let offset=44; offset<longWave.length; offset+=2) longWave.writeInt16LE(Math.sin((offset-44)*0.038)*3000,offset);
    await page.unroute('**/api/voice/tts');
    for (const path of ['tts','gemini-speech']) {
      await page.route(`**/api/voice/${path}`,route=>route.fulfill({contentType:'audio/wav',body:longWave}));
    }
    let staleReply;
    await page.route('**/api/chat/message',route=>{
      const body = route.request().postDataJSON();
      if (body.provider!=='ollama') return route.fallback();
      if (body.transcript==='Remember the color') {
        staleReply = route;
        return;
      }
      return route.fulfill({json:{intent:'assistant_text',response_text:`Local fixture spoken reply: ${body.transcript}`,action_taken:null,requires_confirmation:false,
        data:{provider:'ollama',model:'qwen2.5:0.5b'}}});
    });
    for (const [action,voiceRoute] of [['Gemini','gemini-speech'],['local','tts']]) {
      const starts = await page.evaluate(()=>window.__mockMicStarts);
      const commands = writes.filter(url=>url.endsWith('/api/chat/command')).length;
      await page.getByRole('button',{name:`Start ${action} voice chat`,exact:true}).click();
      await page.getByText('Listening. You can speak at any time.',{exact:true}).waitFor();
      const fixtureLabel = `${action} hands-free question`;
      nextTranscript = fixtureLabel;
      let output = page.waitForResponse(`**/api/voice/${voiceRoute}`);
      await page.evaluate(()=>window.__speakIntoMic());
      assert.equal((await output).status(),200);
      await page.waitForFunction(()=>{
        const player=document.querySelector('#workspace-reply-audio audio');
        if (!player || player.paused || player.currentTime<=0) return false;
        window.__interruptedPlayer=player;
        return true;
      });
      const uploads = writes.filter(url=>url.endsWith('/api/voice/transcribe')).length;
      await page.evaluate(()=>window.__speakIntoMic(0.02,0.22));
      await page.waitForFunction(()=>window.__interruptedPlayer?.currentTime>=0.45);
      assert.equal(await page.evaluate(()=>window.__interruptedPlayer.paused),false,'Quiet noise interrupted the reply');
      assert.equal(writes.filter(url=>url.endsWith('/api/voice/transcribe')).length,uploads);

      nextTranscript = `${action} interruption`;
      const nextChat = page.waitForRequest(request=>request.url().endsWith('/api/chat/message'));
      output = page.waitForResponse(`**/api/voice/${voiceRoute}`);
      await page.evaluate(()=>window.__speakIntoMic());
      await page.waitForFunction(()=>window.__interruptedPlayer.paused && !window.__interruptedPlayer.ended);
      assert.equal(writes.filter(url=>url.endsWith('/api/voice/transcribe')).length,uploads,'Playback did not stop until after transcription');
      const continued = (await nextChat).postDataJSON();
      assert.equal(continued.transcript,nextTranscript);
      assert.ok(continued.history.some(turn=>turn.text===fixtureLabel));
      assert.equal((await output).status(),200);
      assert.equal(await page.evaluate(()=>window.__mockMicStarts),starts+1,'Microphone was reopened mid-session');
      assert.equal(writes.filter(url=>url.endsWith('/api/chat/command')).length,commands);
      const stops = await page.evaluate(()=>window.__mockMicStops);
      await page.getByRole('button',{name:'Stop voice chat',exact:true}).click();
      await page.getByText('Voice chat stopped.',{exact:true}).waitFor();
      await page.waitForFunction(total=>window.__mockMicStops===total,stops+1);
    }
    console.log('GEMINI_AND_LOCAL_CONTINUOUS_MIC_AND_BARGE_IN_OK (Chromium worklet, synthetic speech and provider fixtures)');
    await page.getByRole('button',{name:'Start local voice chat',exact:true}).click();
    await page.getByText('Listening. You can speak at any time.',{exact:true}).waitFor();
    nextTranscript = 'Remember the color';
    let voiceChat = page.waitForRequest(request=>request.url().endsWith('/api/chat/message'));
    await page.evaluate(()=>window.__speakIntoMic());
    assert.equal((await voiceChat).postDataJSON().transcript,nextTranscript);
    await page.getByText('Javo is preparing a reply…',{exact:true}).waitFor();
    nextTranscript = 'Make it blue';
    voiceChat = page.waitForRequest(request=>request.url().endsWith('/api/chat/message'));
    await page.evaluate(()=>window.__speakIntoMic());
    assert.equal((await voiceChat).postDataJSON().transcript,'Remember the color\nMake it blue');
    const countBeforeStale = writes.filter(url=>url.endsWith('/api/voice/tts')).length;
    if (staleReply) await staleReply.fulfill({json:{intent:'assistant_text',response_text:'Cancelled fixture response',data:{provider:'ollama'}}}).catch(()=>{});
    await page.getByText(/Local fixture spoken reply: Remember the color\s+Make it blue/).waitFor();
    await page.getByText(/Local Kokoro voice ready/).waitFor();
    assert.ok(writes.filter(url=>url.endsWith('/api/voice/tts')).length-countBeforeStale<=1,'Superseded reply reached speech synthesis');
    assert.equal(await page.getByText('Cancelled fixture response',{exact:true}).count(),0);
    assert.equal(await page.getByLabel('Companion message').inputValue(),'');
    const stopsBeforeLeaving = await page.evaluate(()=>window.__mockMicStops);
    await page.evaluate(()=>location.hash='/voice-studio');
    await page.getByRole('heading',{name:'Voice studio',exact:true}).waitFor();
    await page.waitForFunction(total=>window.__mockMicStops===total,stopsBeforeLeaving+1);
    console.log('VOICE_CONTINUATION_CANCELS_PENDING_REPLY_AND_NAVIGATION_RELEASES_MIC_OK');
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
      await page.getByLabel(platform+' callback URL',{exact:true}).fill(platform==='youtube'?'':new URL('/oauth/return',process.env.JAVO_SMOKE_URL).href);
      await page.getByRole('button',{name:'Save '+platform+' developer app',exact:true}).click();
      await page.waitForFunction(label=>document.querySelector('[aria-label="'+label+'"]')?.value==='',platform+' client secret');
      await page.getByRole('button',{name:'Add account record',exact:true}).click();
      const dialog=page.getByRole('dialog');
      await dialog.getByLabel('Platform',{exact:true}).selectOption(platform);
      await dialog.getByLabel('Account handle',{exact:true}).fill('synthetic-'+platform);
      await dialog.getByRole('button',{name:'Save account',exact:true}).click();
      await dialog.waitFor({state:'hidden'});
      const connectLabel=platform==='youtube'?'Connect YouTube':'Connect official API';
      const card=page.locator('article,section,div').filter({has:page.getByText('synthetic-'+platform,{exact:true})}).filter({has:page.getByRole('button',{name:connectLabel,exact:true})}).last();
      await card.getByRole('button',{name:connectLabel,exact:true}).click();
      await page.getByLabel('Remote platform account ID').fill({facebook:'12345',instagram:'@SYNTHETIC_IG',youtube:'UCabcdefghijklmnopqrstuv'}[platform]);
      await page.getByText('Stop if the provider shows a warning or the wrong app name',{exact:true}).waitFor();
      assert.equal(await page.getByRole('button',{name:'Prepare official sign-in',exact:true}).isDisabled(),true);
      await page.getByRole('checkbox',{name:'I recognize the developer app and will stop if its consent screen warns me.'}).check();
      if(platform==='youtube'){
        await page.getByRole('button',{name:'Prepare official sign-in',exact:true}).click();
        const link=page.getByRole('link',{name:'Continue with Google',exact:true});
        await link.waitFor(); // Inspect the link; never open real Google authorization in CI.
        assert.equal(new URL(await link.getAttribute('href')).hostname,'accounts.google.com');
        await page.getByLabel('Remote platform account ID').fill('UCabcdefghijklmnopqrstux');
        assert.equal(await link.count(),0);
        assert.equal(await page.getByRole('button',{name:'Prepare official sign-in',exact:true}).isDisabled(),true);
        await page.getByLabel('Remote platform account ID').fill('UCabcdefghijklmnopqrstuv');
        await page.getByRole('checkbox',{name:'I recognize the developer app and will stop if its consent screen warns me.'}).check();
      }
      await page.getByText('Use an existing official access token',{exact:true}).click();
      await page.getByLabel('Social platform access token').fill(platform==='youtube'?'synthetic-google-token':'synthetic-user-token');
      await page.getByRole('button',{name:'Verify and connect API token',exact:true}).click();
      await page.getByText('Remote identity and publishing permissions verified. Credentials saved encrypted.',{exact:true}).waitFor();
      assert.equal(await page.getByLabel('Social platform access token').inputValue(),'');
      await page.getByRole('dialog').getByRole('button',{name:'Close modal',exact:true}).click();
    }
    await page.evaluate(()=>location.hash='/automation');
    await page.getByRole('heading',{name:'Automation',exact:true}).waitFor();
    await page.getByText('No publication timers yet.',{exact:false}).waitFor();
    assert.equal(await page.getByRole('button',{name:'New Rule',exact:true}).count(),0);
    const social=page.getByRole('heading',{name:'Social API connections',exact:true}).locator('..');
    await social.getByRole('button',{name:'Check social API',exact:true}).first().waitFor();
    assert.equal(await social.getByRole('button',{name:'Check social API',exact:true}).count(),3);
    await social.getByRole('button',{name:'Check social API',exact:true}).first().click();
    await page.getByRole('button',{name:'Recheck platform connection',exact:true}).click();
    await page.getByText('Current identity and grant rechecked with the official API.',{exact:true}).waitFor();
    await page.getByRole('dialog').getByRole('button',{name:'Close modal',exact:true}).click();
    const templateDownload=page.waitForEvent('download');
    await page.getByRole('button',{name:'Download reviewed n8n workflow',exact:true}).click();
    const download=await templateDownload;
    assert.equal(download.suggestedFilename(),'n8n-reviewed-drafting.json');
    const file=fs.readFileSync(await download.path(),'utf8');
    const template=JSON.parse(file);
    assert.equal(template.active,false);
    assert(file.includes(new URL(process.env.JAVO_SMOKE_URL).origin),'Downloaded workflow must use the actual runtime port');
    assert(template.nodes.find(node=>node.name==='Optional scheduled start').disabled);
    assert.equal(template.nodes.find(node=>node.name==='Set brief').type,'n8n-nodes-base.set');
    assert(!file.includes('synthetic-ui-key')&&!file.includes('synthetic-page-token'));
    await page.getByRole('link',{name:'Set up n8n grant',exact:true}).click();
    await page.getByLabel('Integration client',{exact:true}).waitFor();
    await page.getByRole('option',{name:'n8n',exact:true}).waitFor({state:'attached'});
    assert.equal(await page.getByLabel('Integration client',{exact:true}).inputValue(),'n8n');
    assert.equal(await page.getByRole('checkbox',{name:'propose workflow',exact:true}).isChecked(),true);
    await page.evaluate(()=>location.hash='/workflows');
    await page.getByText('More workflow templates',{exact:true}).click();
    await page.getByRole('button',{name:'Use social connection check',exact:true}).click();
    await page.getByRole('button',{name:'Save workflow',exact:true}).click();
    await page.getByText('Saved revision 1',{exact:true}).waitFor();
    const paused=page.getByRole('button',{name:'Autopilot: OFF',exact:true});
    if (await paused.count()) await paused.click();
    await page.getByRole('button',{name:'Autopilot: ON',exact:true}).waitFor();
    await page.getByRole('button',{name:'Review manual run',exact:true}).click();
    const accountChoice=page.getByLabel('Fill social account from saved accounts',{exact:true});
    await accountChoice.selectOption({label:'Synthetic Page · facebook'});
    assert.match(await page.getByLabel('Trigger data (JSON)',{exact:true}).inputValue(), /"account_id": "[0-9a-f-]{36}"/);
    await page.getByRole('button',{name:'Confirm manual run',exact:true}).click();
    await page.getByText('Official API grant verified for facebook.',{exact:true}).waitFor();
    await page.getByRole('link',{name:'Open saved checkpoint in Review inbox',exact:true}).waitFor();
    console.log('AUTOMATION_REAL_ACCOUNTS_AND_N8N_DOWNLOAD_SOCIAL_WORKFLOW_OK');
    assert(!(await page.evaluate(()=>JSON.stringify(localStorage))).includes('synthetic-ui-key'));
    assert(!fs.readFileSync(process.env.JAVO_PROVIDER_CONFIG_PATH).includes(Buffer.from('synthetic-ui-key')));
    await page.setViewportSize({width:390,height:844});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false,'Mobile overflow');
    assert.deepEqual(errors,[]);
    console.log('DASHBOARD_GEMINI_FREE_TEXT_VOICE_TELEGRAM_THREE_SOCIAL_API_UI_OK');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
