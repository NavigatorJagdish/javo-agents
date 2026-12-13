<#
.SYNOPSIS
  Builds the Windows x64 installer and portable executable from source.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'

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
Invoke-PackagingStep 'Package the Windows installer and portable executable' $pnpm.Source @(
    '--dir', $desktop, 'run', 'dist:win'
)

Write-Host 'Windows packages are in apps/windows/release/.' -ForegroundColor Green
