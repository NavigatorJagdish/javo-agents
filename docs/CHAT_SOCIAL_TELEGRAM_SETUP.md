# Chat, voice conversation and official account setup

**Dashboard update:** Use [Dashboard chat and Gemini testing](DASHBOARD_CHAT.md) for current conversation and API setup. The social and Telegram instructions below still apply.

Owner request C037/C038 · 23 November 2026. Facebook Pages, Instagram Professional and YouTube are the first supported live publishing destinations. This guide describes the new implementation; live account acceptance still requires your own credentials and permissions.

## 1. Start and configure API chat

1. Open your existing Javo launcher and connect to the local runtime. Restart an older running app to load the new build.
2. Open **Settings**. Save your OpenAI or Gemini API key in the masked field, enable that provider, and save. Keys are encrypted in your runtime profile and are not returned by the API. Do not paste keys into project documents or support chats.
3. Choose a model listed in **Activate API chat**. Select the same default provider in Settings. **Test API connection** checks credentials/model inventory; it does not generate a reply.
4. Explicitly enable cloud requests and save positive daily/monthly USD limits. Saving a key or a budget alone does not enable generation. A ChatGPT subscription does not supply OpenAI API credits.
5. Open **Chat**, type a short message, and send. Conversation works while automation is paused. Emergency stop blocks chat too. Plain chat has no action tools: words such as “resume” cannot silently change runtime controls.

Chat and its recent context go to the selected API provider. Screen history is temporary and clears when you leave the screen. No automatic local fallback or automatic resend occurs. Failed drafts stay available for your review. Provider billing is authoritative: Javo uses conservative reservations and estimates, including a retained hold after an uncertain outcome; limits are not a cap on other apps using the same API key.

The reviewed text-price catalog is dated 23 November and valid through **30 November 2026**. Unknown models or an expired catalog are blocked until prices are reviewed and updated. GPT Sol/Terra/Luna names refer to text models here, not speech voices. No new paid cloud TTS model was introduced.

## 2. Choose text, Voice Chat or Voice Studio

| Screen/action | What happens |
| --- | --- |
| Chat | Normal text conversation. No automatic speech or studio redirect. |
| “Read the last reply aloud” / Read aloud | Your device's speech voice reads it. No model/TTS request. Voice availability and quality depend on the device. |
| “Convert the last reply to audio” | Explicitly requests the existing independent speech engine and returns a playable/downloadable WAV. Maximum 800 characters; longer replies are not silently shortened. Configure Kokoro in Voice Studio first. Local speech requires resumed runtime and adequate resources. |
| Voice Chat | Turn-based microphone conversation, spoken device replies, and the supported explicit runtime commands. This is separate from Voice Studio. |
| Voice Studio | Edit text, voice/effect/emotion presets and pronunciation, generate WAV, or review a transcript using independent Kokoro/Whisper models. |

Voice Chat offers local Whisper if installed, or browser speech recognition with explicit consent that the browser vendor may process microphone audio. Local recognition needs the selected Whisper directory, adequate resources and a resumed runtime. Browser recognition availability varies, especially in Electron; use local recognition or typed chat if unavailable. Capture stops after 30 seconds; finishing sends the transcript as a chat turn. Stop listening/speaking ends capture/playback. Changing screens releases capture resources.

Supported controls are status, pause, emergency stop and explicitly confirmed resume. This is not unrestricted computer control. Continuous realtime speech, wake word, physical microphone quality acceptance and natural emotional speech-model acceptance remain pending. Existing emotion presets are effects/prosody controls. Custom voice training remains owner-deferred.

**Ollama is not required** for Chat, Voice Chat or Voice Studio. Fresh installs and new workflow templates use cloud text providers. Existing explicitly local workflow definitions keep their provider so an old review cannot silently become a paid cloud request. Old pending execution receipts may require fresh review after the authorization contract changes. Independent speech models are not Ollama weights.

## 3. Connect Telegram

1. Create/use your own bot with Telegram's BotFather. Open **Telegram**, enter its token in the masked field, enable private bot chat and save.
2. Javo verifies the bot identity and checks for an existing webhook. If another integration owns its webhook, deliberately migrate that integration first; Javo does not delete it automatically.
3. Generate a one-time pairing command. Open your bot privately and send that command within ten minutes. Keep it private. Pairing records your numeric user ID; usernames do not grant access.
4. Send `/help`, `/status` or a normal chat message. API chat uses the same activated provider and budget as the desktop. Keep Javo and its internet connection running.
5. Enable runtime controls only if desired. `/pause`, `/stop`, `/resume` and an expiring one-use `/confirm` are supported. `/goals` and `/workflows` read supported summaries. Publishing, arbitrary shell commands and approval bypasses are not exposed through the bot.
6. Remove paired IDs to revoke access, or disconnect to remove the local token/pairing/context. Revoke a compromised token with Telegram separately.

Outbound long polling needs no public desktop port. Groups and unpaired senders cannot control the agent. Updates are durably claimed before processing; uncertain delivery is retained as unconfirmed and is not automatically replayed. An update received before a crash can therefore require a new deliberate command; the design does not promise exactly-once remote execution.

## 4. Connect Facebook, Instagram and YouTube

1. Open **Accounts → Official API developer app setup**. Configure your own official developer application. App secrets are encrypted. Saving a username creates only a local planning record.
2. Use **Add account record** and choose the platform. For YouTube select **Connect YouTube** on the saved record. The dialog shows Google OAuth setup if the client is missing and asks for the exact channel ID starting with `UC`, not the `@handle`. For Facebook and Instagram use **Connect official API**.
3. Prefer **Prepare official sign-in**, then follow the official Google/Facebook link and consent. Alternatively use a valid platform-issued user/Page token in the masked token form. YouTube API keys alone cannot authorize uploads.
4. Supply the exact Page/Instagram/channel ID if there are multiple eligible destinations. Javo checks app identity, granted scopes and owned remote identity before saving a verified connection.
5. Recheck the connection before publishing. Removing local credentials does not revoke consent at the provider; use the provider's account settings when revocation is needed.

| Platform | Requirements in this implementation |
| --- | --- |
| Facebook | Facebook Page access with `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, and a publishing task for the selected Page. Personal-profile posting is not supported. |
| Instagram | This adapter uses **Facebook Login** with a Professional Instagram account linked to the authorized Page. Required scopes: `pages_show_list`, `pages_read_engagement`, `instagram_basic`, `instagram_content_publish`. Other Instagram login paths are not implemented here. |
| YouTube | Enable YouTube Data API in your Google project; OAuth user consent with `youtube.readonly` and `youtube.upload`. Use the exact owned channel. Refresh tokens are encrypted and identity/scopes are checked again on refresh/use. |

### Account safety and release gates

- **Stop on a provider warning or unrecognized branding.** Google displays the consent name configured for the OAuth client; an unexpected name should be checked against the intended project and client in Google Cloud. Do not click through the warning, reuse an unrelated client, or substitute a token to get around it. A verified API grant means account identity and scopes were checked, not that the developer app passed provider review.
- **Google / YouTube:** For a one-owner-only setup, use a separate [Google Personal-mode project](https://support.google.com/cloud/answer/15544987) created by the exact Google account that can authorize the intended channel. Use a Desktop OAuth client and enable YouTube Data API v3. This mode cannot be converted into the shared app. For shared use, align the consent name/logo, verified domain, homepage, privacy policy and exact scopes in [Google OAuth verification](https://support.google.com/cloud/answer/13464321). Branding alone does not verify sensitive scopes. Keep the channel ID, selected visibility, Made for Kids choice, and YouTube upload notice in the owner review. Follow [YouTube developer policies](https://developers.google.com/youtube/terms/developer-policies), including consent revocation, data deletion/retention, quota rules and content guidelines.
- **Meta:** Use a Facebook Page you are authorized to publish to; for Javo's Instagram adapter, use the Professional account linked to the authorized Page. Test with legitimate app roles and eligible test assets. For external accounts request [Meta App Review / Advanced Access](https://developers.facebook.com/docs/resp-plat-initiatives/app-review/introduction/) when required and complete any dashboard-required verification and data handling steps. Facebook profile posting is not supported.
- **Other platforms:** Keep unsupported integrations draft-only. Do not add cookie-based publishing, shared passwords, scraping, unofficial posting endpoints, or retry loops that bypass quotas or warnings. Check each official API, access tier, review/audit, rate limits, and content/automation rules before implementing writes.
- **Runtime hold:** Real approval and dispatch are disabled by default, including existing approved schedules while the platform is disabled. Simulations and authorized connection checks remain available. After platform-specific approval and product acceptance, the operator can explicitly configure `JAVO_LIVE_SOCIAL_PLATFORMS` (a JSON list of platform names). Review/cancel old armed timers before enabling anything; an app review is not permission to post to a specific account. Start with one reviewed test, and inspect the existing receipt before retrying any uncertain outcome.

The callback path must be exactly **`/oauth/return`**. Google desktop OAuth supports a runtime loopback callback such as `http://127.0.0.1:8000/oauth/return`. Use the actual runtime port. Meta requires a callback accepted by your app configuration and routed to this runtime. Javo does not create a public HTTPS relay; do not expose the whole owner API. Keep owner authentication and loopback/host protections. Use a correctly configured callback-only relay if your platform app requires HTTPS, or the verified existing-token path. OAuth callbacks use expiring, single-use account/app-bound state; Google uses PKCE. Callback codes/state and token-bearing URLs are redacted from ordinary logs.

Instagram can resolve a handle or account ID returned by the authorized Page list. Facebook and YouTube use their Page or channel IDs. A blank field works when the grant returns one eligible destination.

**Automation → Social API connections** also lets you open and recheck a saved account. **Workflows → Use social connection check** adds the same official API check to a reviewed graph.

For a Google Desktop client on this machine, leave the callback field blank to use the current Javo loopback port. A stale saved loopback port is rejected before sign-in. For Meta browser sign-in, save the callback registered in the developer app. An official token can be verified even if the browser callback is unset.

## 5. Review and publish

1. Import a file or create the supported content asset, select the API-connected destination, and save the caption/options.
2. For Instagram provide a publicly reachable HTTPS image/video URL. Meta fetches this URL; Javo does not upload/host it automatically. The reviewed snapshot includes this URL. Do not use a link whose media can change after review.
3. For YouTube import a local video, choose private/unlisted/public visibility and the made-for-kids setting. The bounded reviewed upload path supports files up to 128 MiB. The default visibility is private. Google OAuth verification is separate from YouTube API quota and audit requirements; confirm both before enabling live use.
4. Open **Review preview**, inspect the exact destination/content/options, choose **Real API publication**, then explicitly approve that snapshot.
5. **Publish now** is a real immediate external action, even if the saved planned time is later. Automation must be resumed. To schedule the reviewed publication instead, choose **Arm reviewed publication timer**. Simulation remains a separate default mode; a simulation button cannot execute an old live approval.
6. Read the saved receipt. “Published” requires a platform ID and successful read-back. Facebook video and YouTube may remain “submitted” while processing. A readable Facebook video ID alone does not certify completed processing. Private/unlisted posts are not public posts. “Unknown” means inspect the provider before doing anything else; do not blindly create another schedule or resend.

Approval binds the exact content/file hash, destination, authorization version and selected mode. Source changes, revocation, pause/stop and mismatched review fingerprints block further mutating calls. Remote side effects already accepted by a provider cannot be undone by emergency stop. No automatic replay follows a timeout or an ambiguous result.

Final platform processing reconciliation, more platform adapters, broader chatbot tools and full multi-store profile backup/recovery remain separate work. See [Content planning and scheduled dispatch](CONTENT_TIMERS.md).

## Verification boundaries

Automated checks use isolated profiles and labelled synthetic official HTTPS responses. They exercise the real API routes, encrypted stores, background poller, publisher and built browser UI; they do not certify real provider billing, app approval, real Telegram delivery, a live post, your microphone or natural voice quality. Actual owner acceptance should first use one short API reply, a private bot conversation and a deliberately reviewed test publication with the intended visibility.

Original MIT license remains unchanged; no external runtime, voice weights or restricted repository source was bundled by this increment.
