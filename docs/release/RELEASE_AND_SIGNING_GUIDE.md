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
- `JavoAgents-<version>-x64.exe` (NSIS installer)
- `JavoAgents-Portable-<version>-x64.exe` (portable executable)

### Set up a trusted signing certificate

For a release under your personal legal name, request an Individual Validation
(IV) Windows code-signing certificate from a publicly trusted CA. For a release
under a registered organization's legal name, request Organization Validation
(OV). Confirm the publisher name, country eligibility, token availability and
total cost with the CA before ordering. The approved name appears as the
publisher in Windows.
[Example IV offering](https://www.ssl.com/products/software-integrity/code-signing/iv/)

For an India-based publisher, check the CA route first. Microsoft's Artifact
Signing Public Trust eligibility currently excludes India for both individual
and organization enrollment.
[Microsoft eligibility](https://learn.microsoft.com/en-us/azure/artifact-signing/quickstart)

Complete identity validation with the CA, then activate the approved hardware
token and install its vendor-provided Windows middleware. Connect the token
while signed in as the Windows user who will build the release. Enter its PIN
in the token's prompt when signing.
[Example Windows token setup](https://www.ssl.com/how-to/getting-started-with-your-code-signing-certificate-installation-configuration-and-your-first-signing-operation/)

### Build with a certificate from the Windows store

List the available signing certificates in PowerShell:

```powershell
Get-ChildItem -Path Cert:\CurrentUser\My -CodeSigningCert |
    Select-Object Subject, Thumbprint, NotAfter, HasPrivateKey
```

Confirm the approved publisher's subject and select its thumbprint. The
certificate should be current and show `HasPrivateKey` as `True`. Run:

```powershell
.\scripts\package-release.ps1 -CertificateThumbprint $approvedThumbprint
```

The build selects that certificate from the current user's store and uses
SHA-256 signing. The private key stays with its signing provider.

For another authorized signing configuration, set up the provider for
electron-builder v26 and pass the exact certificate subject with
`-PublisherSubject $publisherSubject`. Keep signing credentials in the
provider or the signing environment's secret storage.
[electron-builder v26 Windows signing guide](https://www.electron.build/v26/docs/features/code-signing/code-signing-win/)

### Test and publish the signed files

1. The release build verifies the signatures and timestamps of the installer,
   portable app, desktop app and runtime, then writes `SHA256SUMS.txt` for the two
   distributable executables.
2. Use a fresh Windows VM or Windows Sandbox with its normal trust store.
   Verify both executables against the approved publisher and checksums. Run
   the signed installer, launch Javo, verify startup and shutdown, and test
   the approved upgrade and rollback path with a disposable profile. Launch
   the signed portable app separately. The hosted Windows job exercises
   portable startup and shutdown through
   `scripts/verify-windows-portable.cjs <portable-executable>` with Playwright.
   [Windows Sandbox setup](https://learn.microsoft.com/en-us/windows/security/application-security/application-isolation/windows-sandbox/windows-sandbox-install/)
3. Create a GitHub draft for `v0.1.1` from the exact source commit used for the
   signed build. Attach the two tested executables and `SHA256SUMS.txt`. Check
   the uploaded asset digests against the tested files before publishing the
   draft.
   [GitHub release steps](https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository)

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
