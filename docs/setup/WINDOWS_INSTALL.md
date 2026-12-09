# Install Javo Agents on Windows

Use Windows 10 or 11 x64 with Git, Python 3.11, Node.js 24 and pnpm 12.18.0 on your PATH. Open PowerShell in the source checkout.

## Set up and start Javo

```powershell
.\scripts\setup-windows.ps1
.\scripts\start-windows.ps1
```

Setup creates the local Python environment, installs the Dashboard and desktop dependencies from their lockfiles, downloads Electron and builds both apps. You can rerun the setup after a failed dependency download or a source update.

The desktop app starts the runtime on this PC and opens the Dashboard. Open **API setup** in the Dashboard to configure Gemini or OpenAI. For offline chat and speech, run setup with `-InstallLocalModels` and follow the [local model guide](LOCAL_AI_SETUP.md).

Use the Windows system tray to open the Dashboard, pause or resume automation, or request Emergency Stop. For the Android USB test app, see the [Android build and pairing guide](../ANDROID_WORKSPACE_TEST.md).

## Build an installer

The [Windows packaging guide](../WINDOWS_PACKAGING.md) covers preparing the bundled runtime and building the Windows development installer.
