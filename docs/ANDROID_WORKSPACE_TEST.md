# Test Javo on Android

The Android workspace opens the same Dashboard and uses the same profile as Javo on your Windows PC. Chat, Voice Chat, Voice Studio, agents, workflows, approvals, accounts and the other Dashboard sections use your existing runtime. Heavy models, scheduled work and media generation run on the PC. Keep Javo running while testing. A local path entered in the app refers to Windows. Official social sign-in callbacks should be completed from the Windows Dashboard.

## Install and connect

1. Start the updated Windows Javo app. In **Settings → Android test access**, note the runtime port. The usual port is `8000`.
2. On an Android 8 or newer test phone, enable **Developer options → USB debugging**. Connect it to the PC with a data cable. Unlock the phone and allow debugging for this PC. On Windows, install [Android SDK Platform-Tools](https://developer.android.com/tools/releases/platform-tools) if `adb` is missing.
3. Extract the test kit and open PowerShell in that folder. Run the following command, replacing `8000` if the Windows Dashboard shows a different port.

   ```powershell
   .\Connect-Javo-Android.ps1 -RuntimePort 8000 -Apk .\Javo-Agents-Android-Test.apk
   ```

   The APK is signed with a local test key for sideloading. Alternatively, transfer the APK and open it on the phone, then run the same helper without `-Apk`.

4. In Windows Javo, click **Generate Android code**. Open **Javo Agents** on the phone and enter the code within five minutes. The phone uses a separate two-hour workspace session. **Revoke Android access** on Windows blocks further requests from that session.
5. Try a message and a follow-up. In **Dashboard → Voice**, start Gemini or local voice, grant microphone permission, then interrupt a spoken reply with a follow-up. Visit **Workflows** and **AI Team** to check that shared data appears. To save a generated file, use its Download button and choose a destination on the phone. This test build supports exports up to 64 MiB.

When finished, revoke any active session on Windows and unplug the phone. To remove the USB mapping while it is still plugged in, run `./Connect-Javo-Android.ps1 -Disconnect`. Reconnect the phone and rerun the helper after moving the runtime to another port or restarting the USB connection. A fully closed app needs a new code.

## Build from source

Use JDK 17, Gradle 8.9 or later in the 8.x series, and Android SDK Platform 35. Prepare the current Dashboard with `pnpm --dir apps/dashboard build`, then run `gradle -p apps/android/workspace assembleRelease` from the repository root. The APK is written to `apps/android/workspace/build/outputs/apk/release/`. The older Compose companion remains a separate Android project under `apps/android/app`.
