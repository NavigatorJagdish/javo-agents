# Release and Signing Guide (Windows & Google Play)

## 1. Windows Desktop Installer (`apps/windows/`)

### Build Windows packages

In Windows x64 PowerShell with Python 3.11, Node.js 24 and pnpm 12.18.0,
run the following command from the repository root.

```powershell
.\scripts\package-release.ps1
```

The script builds the Dashboard, desktop shell, icons and self-contained backend.
See the [Windows packaging guide](../WINDOWS_PACKAGING.md) for verification.

Output artifacts appear in `apps/windows/release/`:
- `JavoAgents-0.1.0-x64.exe` (NSIS Installer)
- `JavoAgents-Portable-0.1.0-x64.exe` (Portable Executable)

### Verify signing before public distribution

Configure the authorized Windows signing identity in the build environment. For
a file-backed identity, electron-builder reads `WIN_CSC_LINK` and
`WIN_CSC_KEY_PASSWORD` from the environment. Keep the private key and password
in the signing environment's secret storage. For a certificate store or a
cloud signing profile, follow the configuration for the pinned builder major.
[electron-builder v26 Windows signing guide](https://www.electron.build/v26/docs/features/code-signing/code-signing-win/)

Verify the signature and expected publisher on each release executable with
`signtool verify /pa /v <path-to-executable>`. Generate release checksums after
signing.

---

## 2. Google Play Readiness (`apps/android/`)

### Pre-Submission Checklist
1. **Signing Keystore**: Generate a release upload keystore (`keytool -genkey -v -keystore javo-upload.jks ...`) and opt into **Play App Signing**. Never commit `.jks` or `keystore.properties` to Git.
2. **Build AAB**:
   ```bash
   cd apps/android
   ./gradlew bundleRelease
   ```
3. **Permissions Justification** (see `apps/android/play-store/permissions-justification.md`):
   - `RECORD_AUDIO` + `FOREGROUND_SERVICE_MICROPHONE`: Used strictly when user taps Push-to-Talk in Voice Mode.
   - `CAMERA`: Used strictly for scanning Windows pairing QR code.
   - `POST_NOTIFICATIONS`: Approval alerts and task completion notices.
4. **Data Safety & Policy Compliance**:
   - No dynamic executable code downloading (`DexClassLoader` / remote scripts).
   - No background audio recording without visible notification.
   - Accurate Data Safety disclosure (`apps/android/play-store/data-safety.md`).
5. **Internal Testing Track**: Upload `.aab` to Google Play Console Internal Testing first, verify on physical Android 12–15 devices, then promote to Closed/Production.
