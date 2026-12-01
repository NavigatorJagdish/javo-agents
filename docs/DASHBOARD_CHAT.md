# Dashboard chat and Gemini testing

1. Quit the running desktop app from its tray menu and reopen the existing Javo launcher to load the updated Dashboard.
2. Open **Dashboard → API setup** and choose **OpenAI API**, **Gemini API** or **Gemini Free Tier**. For the Free Tier path, paste a Gemini key from a [Google AI Studio](https://aistudio.google.com/api-keys) project on the Free tier without active billing. Confirm the project status and choose **Save and enable Gemini test**. The app stores the key encrypted.
3. Send a short message in the Dashboard composer. Try a follow-up, then choose **Voice → Start Gemini voice chat** or **Start local voice chat**. Speak without pressing a button for each turn. You can interrupt a reply by speaking. Use **Stop voice chat** to release the microphone.
4. To edit what Whisper hears before sending, use **Record a message** with **Review transcript before sending**. Browser recognition requires its own consent. **Spoken reply** lets you choose device voice, local Kokoro or Gemini voice for manual turns. Play or save generated WAVs in the conversation. For a local WAV, choose device voice and ask to “convert the last reply to audio”, or use Voice Studio.
5. In **AI Team**, select a role, supply a brief and queue its report. Resume the runtime for queued work. **Workflows → Use image and video briefs** runs two specialists in sequence. After reviewing the saved checkpoint, open each result in Creation Studio with **Use as image brief** or **Use as video brief**. Rendering requires a working local ComfyUI service and the matching models.

Dashboard fetches the connected project's official model list. **Auto** selects a listed chat model that fits the current settings. You can select another compatible model or choose **Refresh models** after changing access. If the provider rejects a listed model as unavailable, Javo keeps your draft and excludes the model temporarily. Send again explicitly to use the updated selection. Text generation requires both a compatible chat endpoint and a current cost limit.

If a model disappears between loading the list and sending a reply, Javo puts the draft back in the composer and refreshes the list. The model selector returns to **Auto**. Wait for the new list, review the model, and send when ready.

Gemini test mode selects a listed Free tier Flash-Lite model and allows 10 attempts per profile per UTC day across chat, voice synthesis, agents and workflows. A spoken Gemini reply normally uses one chat request and one speech request. Google controls the project's own quotas. A key cannot tell Javo the project's billing tier. Test mode turns off paid activation, and changing the Gemini key or model clears permission for test mode. Paid speech shares the saved Javo API limits. See [Gemini billing](https://aistudio.google.com/docs/billing) and [Gemini speech pricing](https://aistudio.google.com/docs/pricing#gemini-2.5-flash-preview-tts).

For OpenAI and standard Gemini, the provider form opens with **Choose model automatically** checked. Paste a project key and save. Javo lists models using that key, keeps the current compatible model when available or selects a reviewed low-cost option, and saves the key and model together. With a saved key, leave the replacement field blank and save to rediscover and persist its default. A refused key or empty compatible list leaves the prior configuration available. The same form is available in Settings and the setup wizard. Dashboard API setup also selects the connected provider for chat. OpenAI generation requires API credits or billing access and explicit Javo API activation within saved limits. A key alone does not provide free credits. Your OpenAI account determines whether you have a trial, credit grant or other available API balance.

### When OpenAI lists a model but a reply fails

OpenAI can list models for a valid key before that project's generation is available. Javo shows whether generation was blocked by its local activation/limits, OpenAI credits, a configured spend limit, the organization usage limit, or a request/token rate limit when the provider identifies the condition. The original draft remains in the composer for an explicit retry after the cause is resolved.

AI Team has 28 API-backed report roles and two local summary roles. The API roles use the supplied brief and save editable reports. Budget Guardian reads the usage ledger, and Goal Persistence reads the selected saved goal. Publication, release, device, security and integration reports describe evidence and suggested checks. To perform an action, use its dedicated screen and review controls.

Saved workflow nodes with an explicit provider retain that selection. New AI Prompt nodes use the default API provider and can invoke an enabled specialist. Graphs authored with unsupported legacy nodes remain editable. The new-node toolbar shows runnable node types. A queued Gemini workflow or specialist request requires a fresh review if its test or paid mode changes.

### Use local chat and voice

1. On Windows x64, `scripts/setup-windows.ps1 -InstallLocalModels` installs the separate Ollama CPU runtime and selects the [hardware-fit model set](setup/LOCAL_AI_SETUP.md). The 8 GB class uses `qwen2.5:0.5b` with Whisper and Kokoro. If you use a custom `-ModelRoot`, set `JAVO_LOCAL_AI_ROOT` to the same folder before starting Javo.
2. In Dashboard, click **Prepare Local Ollama**. With older saved Ollama settings, **Use installed Local Ollama** switches only the Ollama configuration to the installed service. The provider appears after the model is listed. The managed service listens on `127.0.0.1:11435` with cloud features disabled. An existing separately configured Ollama service is also supported.
3. In **Dashboard → Voice**, select **Start Gemini voice chat** or **Start local voice chat**. One microphone session listens continuously, including during playback. A pause sends the detected utterance to local Whisper. Speaking during a reply stops playback, and speech detected during generation cancels the pending reply locally. The browser requests echo cancellation and noise suppression. Detection depends on the microphone, speaker volume and room noise.
4. **Stop voice chat** or leave Dashboard to release the microphone. Gemini receives transcript and reply text through the existing text and speech requests using saved limits. Local voice uses Qwen and Kokoro. Both generate replies after a detected pause, so response time depends on transcription and synthesis. Voice Studio handles recorded files, exports and custom model locations.
5. Recent conversation stays in this tab. Changing providers clears that context. Local text and speech check CPU and RAM even while automation is paused. Emergency Stop blocks local and cloud conversation.

The [OpenJarvis source](https://github.com/open-jarvis/OpenJarvis/tree/3b143af865cdc6db7af914c2a70b00229e2a9bd1) was the reference for role-separated conversation history and finishing recording on a pause. Javo implements these patterns in its existing code and runs its existing providers. The hosted website remains an interactive draft preview.

[Social account and Telegram setup](CHAT_SOCIAL_TELEGRAM_SETUP.md) still uses the existing connection screens.

### Run the isolated chat evaluation

With Javo's Python development environment and Node.js installed, run these commands from the repository root in PowerShell:

```powershell
$env:JAVO_PROMPTFOO_ROOT = Join-Path $env:LOCALAPPDATA 'JavoAgents\qa\promptfoo'
npm install --prefix $env:JAVO_PROMPTFOO_ROOT --ignore-scripts --save-exact promptfoo@0.126.0
.\services\local-runtime\.venv\Scripts\python.exe scripts/verify-dashboard.py --scenario chat-eval
```

The harness starts an isolated Javo runtime and uses synthetic OpenAI and Gemini responses. It tests model selection, validation, owner access and text-only responses with no tool dispatch. The test does not grade answer quality or verify real provider access. Promptfoo stays outside the application dependency tree.
