[CmdletBinding()]
param(
    [ValidateRange(1, 65535)][int]$RuntimePort = 8000,
    [ValidatePattern('^[a-zA-Z0-9_.:-]+$')][string]$Serial,
    [string]$Apk,
    [switch]$Disconnect
)

$ErrorActionPreference = 'Stop'
$adb = (Get-Command adb.exe -ErrorAction SilentlyContinue).Source
if (-not $adb) {
    $sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
    $adb = Join-Path $sdk 'platform-tools\adb.exe'
}
if (-not (Test-Path -LiteralPath $adb -PathType Leaf)) {
    throw 'Install Android SDK Platform-Tools or add adb.exe to PATH.'
}
$device = if ($Serial) { @('-s', $Serial) } else { @('-d') }
$phonePort = 'tcp:8796'

if ($Disconnect) {
    & $adb @device reverse --remove $phonePort
    if ($LASTEXITCODE -ne 0) { throw 'Could not remove the phone connection.' }
    return
}

$status = Invoke-RestMethod -Uri "http://127.0.0.1:$RuntimePort/auth/status" -TimeoutSec 5
if (-not $status.configured) { throw 'Start the Windows Javo app with owner access enabled.' }

if ($Apk) {
    $apkFile = Get-Item -LiteralPath $Apk
    if ($apkFile.PSIsContainer -or $apkFile.Extension -ne '.apk') { throw 'Choose the Javo Android APK.' }
    & $adb @device install -r $apkFile.FullName
    if ($LASTEXITCODE -ne 0) { throw 'Could not install the APK. Check USB debugging authorization on the phone.' }
}

$existing = @(& $adb @device reverse --list)
if ($LASTEXITCODE -ne 0) { throw 'Connect and unlock one USB Android device, then allow USB debugging.' }
$mapped = $existing | Where-Object { $_ -match '\s+tcp:8796\s+' }
if ($mapped -and $mapped -notmatch "\s+tcp:$RuntimePort\s*$") {
    throw 'Phone port 8796 already forwards to a different service. Use -Disconnect first.'
}
if (-not $mapped) {
    & $adb @device reverse --no-rebind $phonePort "tcp:$RuntimePort"
    if ($LASTEXITCODE -ne 0) { throw 'The phone could not connect to the Windows Javo runtime.' }
}

Write-Host 'Android USB link ready. Open Javo Agents on the phone. In Windows Javo, use Settings > Android test access > Generate Android code.'
