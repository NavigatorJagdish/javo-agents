<# NSIS install and version transition checks in an isolated hosted Windows runner. #>
[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)][string]$Installer,
    [string]$PreviousInstaller
)
$ErrorActionPreference = "Stop"
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or -not $env:RUNNER_TEMP) {
    throw "Run this installer test on a fresh GitHub-hosted Windows runner."
}

function Get-InstallerDetails {
    param([string]$FilePath)
    $resolved = (Resolve-Path -LiteralPath $FilePath).Path
    if ((Split-Path -Leaf $resolved) -notmatch '^JavoAgents-(?<version>\d+\.\d+\.\d+)-x64\.exe$') {
        throw "Expected a versioned x64 Javo NSIS installer."
    }
    @{ Path = $resolved; Version = [version]$Matches.version }
}

$candidate = Get-InstallerDetails $Installer
if ($PreviousInstaller) {
    $previous = Get-InstallerDetails $PreviousInstaller
    if ($previous.Version -ge $candidate.Version) { throw "The upgrade requires an older previous installer." }
    $passes = @(
        @{ Name = 'BASELINE_INSTALL'; Package = $previous; Remove = $false }
        @{ Name = 'UPGRADE'; Package = $candidate; Remove = $false }
        @{ Name = 'ROLLBACK'; Package = $previous; Remove = $true }
    )
} else {
    $passes = @(
        @{ Name = 'CYCLE_1'; Package = $candidate; Remove = $true }
        @{ Name = 'CYCLE_2'; Package = $candidate; Remove = $true }
    )
}

$tempRoot = [IO.Path]::GetFullPath($env:RUNNER_TEMP).TrimEnd([IO.Path]::DirectorySeparatorChar)
$qaRoot = Join-Path $tempRoot ("javo-installer-" + [guid]::NewGuid().ToString("N"))
$installTarget = Join-Path $qaRoot "app"
$stateTarget = Join-Path $qaRoot "qa-profile"
New-Item -ItemType Directory -Path $stateTarget -Force | Out-Null

function Assert-IsolatedInstallTarget {
    $resolved = [IO.Path]::GetFullPath($installTarget)
    $expected = [IO.Path]::GetFullPath((Join-Path $qaRoot "app"))
    if ($resolved -cne $expected -or -not $resolved.StartsWith($tempRoot + [IO.Path]::DirectorySeparatorChar)) {
        throw "Installer test target escaped its isolated temporary root."
    }
    if (-not ([IO.Path]::GetFileName($qaRoot)).StartsWith("javo-installer-")) {
        throw "Unexpected installer test directory."
    }
}

$marker = Join-Path $stateTarget "owner-marker.txt"
Set-Content -LiteralPath $marker -Value "QA data must survive installer transitions" -NoNewline
$protectedFiles = @(
    $marker
    (Join-Path $stateTarget "runtime/runtime-control.json")
    (Join-Path $stateTarget "runtime/provider-config.enc")
    (Join-Path $stateTarget "runtime/provider-config.key.dpapi")
)

function Assert-ProfilePreserved {
    param([hashtable]$ExpectedHashes)
    foreach ($file in $ExpectedHashes.Keys) {
        if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -cne $ExpectedHashes[$file]) {
            throw "Installer test changed preserved profile file: $(Split-Path -Leaf $file)"
        }
    }
}

$previousEnvironment = @{
    JAVO_SMOKE_PROFILE = $env:JAVO_SMOKE_PROFILE
    JAVO_SMOKE_PRESERVE_PROVIDER = $env:JAVO_SMOKE_PRESERVE_PROVIDER
    JAVO_SMOKE_EXPECT_PROVIDER = $env:JAVO_SMOKE_EXPECT_PROVIDER
    JAVO_SMOKE_EXPECT_VERSION = $env:JAVO_SMOKE_EXPECT_VERSION
}
$savedHashes = @{$marker = (Get-FileHash -LiteralPath $marker -Algorithm SHA256).Hash}
$expectProfile = $false
try {
    $env:JAVO_SMOKE_PROFILE = $stateTarget
    $env:JAVO_SMOKE_PRESERVE_PROVIDER = "1"
    foreach ($pass in $passes) {
        $version = $pass.Package.Version.ToString()
        Write-Output "NSIS_QA_$($pass.Name) $version"
        $env:JAVO_SMOKE_EXPECT_PROVIDER = if ($expectProfile) { "1" } else { "0" }
        $env:JAVO_SMOKE_EXPECT_VERSION = $version
        Assert-IsolatedInstallTarget
        # NSIS requires /D last and consumes the remaining directory argument.
        $setup = Start-Process -FilePath $pass.Package.Path -ArgumentList @("/S", "/D=$installTarget") -WindowStyle Hidden -PassThru -Wait
        if ($setup.ExitCode -ne 0) {
            # Diagnostic evidence only; never relax Windows protection or retry away a crash.
            Get-WinEvent -FilterHashtable @{LogName="Application"; Id=1000; StartTime=(Get-Date).AddMinutes(-2)} -ErrorAction SilentlyContinue |
                Where-Object Message -Like "*JavoAgents*" | Select-Object -First 3 TimeCreated, Message | Format-List | Out-Host
            throw "NSIS $($pass.Name) failed: $($setup.ExitCode)"
        }
        $appExe = Join-Path $installTarget "Javo Agents.exe"
        if (-not (Test-Path -LiteralPath $appExe)) { throw "Installed application is missing." }
        Assert-ProfilePreserved $savedHashes
        node (Join-Path $PSScriptRoot "verify-packaged-desktop.cjs") $appExe
        if ($LASTEXITCODE -ne 0) { throw "Installed application lifecycle test failed." }
        Assert-ProfilePreserved $savedHashes
        if (-not $expectProfile) {
            foreach ($file in $protectedFiles) {
                $savedHashes[$file] = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash
            }
            $expectProfile = $true
        }
        if (-not $pass.Remove) { continue }
        $uninstallers = @(Get-ChildItem -LiteralPath $installTarget -File -Filter "Uninstall*.exe")
        if ($uninstallers.Count -ne 1) { throw "Expected one application uninstaller." }
        Assert-IsolatedInstallTarget
        # _?= keeps uninstall synchronous instead of returning from a self-copy launcher.
        $uninstall = Start-Process -FilePath $uninstallers[0].FullName -ArgumentList @("/S", "_?=$installTarget") -WindowStyle Hidden -PassThru -Wait
        if ($uninstall.ExitCode -ne 0) { throw "NSIS uninstallation failed: $($uninstall.ExitCode)" }
        $deadline = [DateTime]::UtcNow.AddSeconds(20)
        while ((Test-Path -LiteralPath $appExe) -and [DateTime]::UtcNow -lt $deadline) {
            Start-Sleep -Milliseconds 200
        }
        if (Test-Path -LiteralPath $appExe) { throw "Uninstaller did not remove the application." }
        Assert-ProfilePreserved $savedHashes
    }
    if ($PreviousInstaller) {
        Write-Output "NSIS_UPGRADE_ROLLBACK_QA_PROFILE_PRESERVED_OK"
    } else {
        Write-Output "NSIS_INSTALL_REINSTALL_QA_PROFILE_PRESERVED_OK"
    }
} finally {
    foreach ($name in $previousEnvironment.Keys) {
        [Environment]::SetEnvironmentVariable($name, $previousEnvironment[$name], 'Process')
    }
}
# Preserve this fresh test root for runner-level cleanup; never remove unrelated data.
