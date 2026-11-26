# Dashboard chat and Gemini testing

1. Quit the running desktop app from its tray menu and reopen the existing Javo launcher to load the updated Dashboard.
2. Open **Dashboard → API setup**. Paste a Gemini key from a [Google AI Studio](https://aistudio.google.com/api-keys) project on the Free tier without active billing. Confirm the project status and choose **Save and enable Gemini test**. The app stores the key encrypted.
3. Send a short message in the Dashboard composer. Try a follow-up, then turn on **Voice** to talk in the same conversation. Local microphone recognition uses configured Whisper. Browser recognition is available on supported devices after you allow it. Voice replies use your device's speech voices.
4. Say or type “read the last reply aloud” to hear it. “Convert the last reply to audio” requests a downloadable WAV through the configured local speech engine. You can send an existing draft to Audio, Image or Video tools from **Use draft in studio**.
5. In **AI Team**, select a specialist, supply a brief and queue a draft. Resume the runtime for queued work. For a ready-made graph, choose **Workflows → Use caption and quality review**. The AI Prompt nodes use your default provider to draft and check the caption. The review node waits for your decision before the run finishes.

Dashboard fetches the connected project's official model list. **Auto** selects a listed chat model that fits the current settings. You can select another compatible model or choose **Refresh models** after changing access. If the provider rejects a listed model as unavailable, Javo keeps your draft and excludes the model temporarily. Send again explicitly to use the updated selection. Text generation requires both a compatible chat endpoint and a current cost limit.

Gemini test mode selects a listed Free tier Flash-Lite model and allows 10 attempts per profile per UTC day across chat, agents and workflows. Google controls the project's own quota and may stop requests sooner. A key cannot tell Javo the project's billing tier. Test mode turns off paid activation, and changing the Gemini key or model clears permission for test mode. See [Gemini billing](https://aistudio.google.com/docs/billing) and [Gemini model pricing](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite).

For OpenAI, save and enable a key in **Settings** and use a reviewed model. The account needs API credits or billing access. A key alone does not provide free credits. Your OpenAI account determines whether you have a trial, credit grant or other available API balance.

AI Team offers eight API-backed drafting tasks covering captions and scripts, brand voice, content review, repurposing, growth experiments, weekly analysis, trend ideas and reply drafts. The goal and usage summary roles read saved local data. Drafting tasks use your supplied brief, and results are available in execution receipts. Enable **Show archived and unavailable roles** to inspect older definitions.

Saved workflow nodes with an explicit provider retain that selection. New AI Prompt nodes use the default API provider and can invoke an enabled specialist. Graphs authored with unsupported legacy nodes remain editable. The new-node toolbar shows runnable node types. A queued Gemini workflow or specialist request requires a fresh review if its test or paid mode changes.

[Social account and Telegram setup](CHAT_SOCIAL_TELEGRAM_SETUP.md) still uses the existing connection screens.
