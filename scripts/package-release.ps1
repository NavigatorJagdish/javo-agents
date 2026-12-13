<#
.SYNOPSIS
  Builds the Windows x64 installer and portable executable from source.
#>
[CmdletBinding()]
param(
    [ValidateNotNullOrEmpty()]
    [string]$PublisherSubject,

    [ValidatePattern('^[0-9a-fA-F]{40}$')]
    [string]$CertificateThumbprint
)

$ErrorActionPreference = 'Stop'

if ($CertificateThumbprint) {
    $now = Get-Date
    $certificate = Get-ChildItem -LiteralPath 'Cert:\CurrentUser\My' -CodeSigningCert |
        Where-Object {
            $_.Thumbprint -ieq $CertificateThumbprint -and $_.HasPrivateKey -and
            $_.NotBefore -le $now -and $_.NotAfter -gt $now
        } | Select-Object -First 1
    if (-not $certificate) {
        throw 'The selected code-signing certificate and its key are unavailable to this Windows user.'
    }
    if ($PublisherSubject -and $certificate.Subject -cne $PublisherSubject) {
        throw 'The selected certificate has a different publisher subject.'
    }
    $PublisherSubject = $certificate.Subject
}

function Invoke-PackagingStep {
    param([string]$Step, [string]$Executable, [string[]]$Arguments)

    Write-Host $Step -ForegroundColor Cyan
    & $Executable @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "$Step failed with exit code $LASTEXITCODE."
    }
}

$repo = Split-Path -Parent $PSScriptRoot
$desktop = Join-Path $repo 'apps/windows'
$python = Join-Path $repo 'services/local-runtime/.venv/Scripts/python.exe'

& (Join-Path $PSScriptRoot 'setup-windows.ps1')
$pnpm = Get-Command pnpm -CommandType Application |
    Where-Object Extension -In '.exe', '.cmd' | Select-Object -First 1

Invoke-PackagingStep 'Install Windows packaging tools' $python @(
    '-m', 'pip', 'install', 'pyinstaller>=6.11,<7', 'pillow'
)
Invoke-PackagingStep 'Check packaging dependencies' $python @('-m', 'pip', 'check')
Invoke-PackagingStep 'Generate Windows icons' $python @(
    (Join-Path $repo 'packages/brand-assets/icons/generate_icons.py')
)
Invoke-PackagingStep 'Build and verify the bundled Windows runtime' $python @(
    (Join-Path $PSScriptRoot 'build-desktop-runtime.py')
)
$packageArguments = @('--dir', $desktop, 'run', 'dist:win')
if ($PublisherSubject) {
    $packageArguments += '--config.forceCodeSigning=true'
}
if ($CertificateThumbprint) {
    $packageArguments += "--config.win.signtoolOptions.certificateSha1=$CertificateThumbprint"
}
Invoke-PackagingStep 'Package the Windows installer and portable executable' $pnpm.Source $packageArguments

if ($PublisherSubject) {
    $version = (Get-Content -LiteralPath (Join-Path $desktop 'package.json') -Raw | ConvertFrom-Json).version
    $release = Join-Path $desktop 'release'
    $publicFiles = @(
        (Join-Path $release "JavoAgents-$version-x64.exe")
        (Join-Path $release "JavoAgents-Portable-$version-x64.exe")
    )
    $files = $publicFiles + @(
        (Join-Path $release 'win-unpacked/Javo Agents.exe')
        (Join-Path $release 'win-unpacked/resources/runtime/javo-runtime.exe')
    )
    $verification = @{ Files = $files; PublisherSubject = $PublisherSubject }
    if ($CertificateThumbprint) { $verification.CertificateThumbprint = $CertificateThumbprint }
    & (Join-Path $PSScriptRoot 'verify-windows-signatures.ps1') @verification
    Get-FileHash -LiteralPath $publicFiles -Algorithm SHA256 | ForEach-Object {
        "{0} *{1}" -f $_.Hash.ToLowerInvariant(), (Split-Path -Leaf $_.Path)
    } | Set-Content -LiteralPath (Join-Path $release 'SHA256SUMS.txt') -Encoding ascii
}

Write-Host 'Windows packages are in apps/windows/release/.' -ForegroundColor Green
