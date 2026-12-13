# Build and verify Windows packages

The desktop release must include its own Python backend. A copy of Python
source is insufficient on a clean PC. The package now expects a PyInstaller
one-directory bundle under `apps/windows/build/runtime/javo-runtime/` and
launches its `javo-runtime.exe` directly. Development still uses Python.
Packaged mode does not fall back to a machine-wide Python installation.

Use Windows x64 with Python 3.11, Node.js 24 and pnpm 12.18.0 on PATH.
From the repository root in PowerShell, run:

```powershell
.\scripts\package-release.ps1
```

The script runs the Windows source setup to install locked JavaScript
dependencies and build the Dashboard and desktop shell. It then installs the
Python packaging tools in the runtime virtual environment, generates the icons,
and builds the runtime. The runtime build runs an import and agent registry
self-test and writes a SHA-256 manifest on success.
The installer and portable executable are written to `apps/windows/release/`.
Model weights, FFmpeg and optional local AI services are installed separately.
Dependency ranges are not a reproducible release lock; retain the actual build
environment inventory and establish locked dependencies before release.

`verify:package` and the electron-builder `beforePack` hook reject missing
dashboard/icon/runtime payloads, missing Python DLLs, failed self-test markers
and checksum mismatches. The manifest binds the bundle to the backend Python
source and dependency declarations. The build command writes files locally.
See the [release and signing guide](release/RELEASE_AND_SIGNING_GUIDE.md) for
signature verification.

Release acceptance still requires a clean Windows VM without Python: install,
authenticated healthy backend, import/review/approve/simulate/receipt flow,
tray pause/stop, quit with no orphan runtime, restart with stop state restored,
uninstall/reinstall preserving owner data, and signing/update verification.
Use isolated test data. Installer existence alone does not pass these checks.

## CI verification

CI runs `package-release.ps1` on a fresh hosted Windows runner. It exercises
the resulting installer in a disposable profile and checks that uninstall and
reinstall preserve a saved goal, encrypted credentials and the emergency stop.
The same runner builds the pinned Windows 0.1.0 development source, updates
that installation to the candidate version and rolls back in place. The test
starts the installed app at each version and verifies the same profile data.
On a public repository, retaining the unsigned installer requires selecting
**retain_installer** when manually running the workflow. Repository readers
can download the retained artifact for one day.

Windows [run 48354475387](https://github.com/NavigatorJagdish/javo-agents/actions/runs/48354475387)
verified the previous packaging flow, including startup with Python absent
from the app's PATH and profile preservation across NSIS reinstall. A production
release still requires signature verification and acceptance on a Windows
customer machine.
