<#
.SYNOPSIS
  Builds the Javo Agents desktop preview from source on Windows.
.DESCRIPTION
  Installs the local runtime into its own Python environment, uses the checked-in
  JavaScript lockfiles, and builds the Dashboard and Electron shell.
#>
[CmdletBinding()]
param(
    [switch]$InstallLocalModels,
    [string]$ModelRoot = (Join-Path $env:LOCALAPPDATA 'JavoAgents\models'),
    [string]$OllamaArchive
)

$ErrorActionPreference = 'Stop'

function Invoke-SetupStep {
    param([string]$Step, [string]$Executable, [string[]]$Arguments)

    Write-Host $Step -ForegroundColor Cyan
    & $Executable @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "$Step failed with exit code $LASTEXITCODE."
    }
}

$repo = Split-Path -Parent $PSScriptRoot
$runtime = Join-Path $repo 'services/local-runtime'
$dashboard = Join-Path $repo 'apps/dashboard'
$desktop = Join-Path $repo 'apps/windows'
$venv = Join-Path $runtime '.venv'
$venvPython = Join-Path $venv 'Scripts/python.exe'
$node = Get-Command node.exe -ErrorAction SilentlyContinue
$npm = Get-Command npm.cmd -ErrorAction SilentlyContinue
$pnpm = Get-Command pnpm -CommandType Application -ErrorAction SilentlyContinue |
    Where-Object Extension -In '.exe', '.cmd' | Select-Object -First 1
if (-not ($node -and $npm -and $pnpm)) {
    throw 'Install Node.js and pnpm, then reopen PowerShell. The source guide uses Node.js 24 and pnpm 12.18.0.'
}

if (-not (Test-Path -LiteralPath $venvPython -PathType Leaf)) {
    $pythonLauncher = Get-Command py.exe -ErrorAction SilentlyContinue
    if ($pythonLauncher) {
        Invoke-SetupStep 'Create the Python environment' $pythonLauncher.Source @('-3.11', '-m', 'venv', $venv)
    } else {
        $python = Get-Command python.exe -ErrorAction SilentlyContinue
        if (-not $python) { throw 'Install Python 3.11, then reopen PowerShell.' }
        Invoke-SetupStep 'Create the Python environment' $python.Source @('-m', 'venv', $venv)
    }
}

Invoke-SetupStep 'Check the Python environment' $venvPython @(
    '-c', "import sys; sys.exit(0 if sys.version_info >= (3, 11) else 'Javo requires Python 3.11 or newer.')"
)
Invoke-SetupStep 'Install local runtime dependencies' $venvPython @(
    '-m', 'pip', 'install', '-r', (Join-Path $runtime 'requirements.txt'), 'apscheduler<4'
)
Invoke-SetupStep 'Check local runtime dependencies' $venvPython @('-m', 'pip', 'check')

# Keep icon generation optional for developers who have already installed Pillow.
$iconScript = Join-Path $repo 'packages/brand-assets/icons/generate_icons.py'
if (Test-Path -LiteralPath $iconScript -PathType Leaf) {
    $pillowAvailable = & $venvPython -c "from importlib.util import find_spec; print(find_spec('PIL') is not None)"
    if ($pillowAvailable -eq 'True') {
        & $venvPython $iconScript
        if ($LASTEXITCODE -ne 0) { Write-Warning 'Optional app icons could not be generated.' }
    }
}

Invoke-SetupStep 'Install Dashboard dependencies' $npm.Source @(
    '--prefix', $dashboard, 'ci', '--ignore-scripts', '--no-audit', '--no-fund'
)
Invoke-SetupStep 'Build the Dashboard' $npm.Source @('--prefix', $dashboard, 'run', 'build')
Invoke-SetupStep 'Install desktop dependencies' $pnpm.Source @(
    '--dir', $desktop, 'install', '--frozen-lockfile', '--ignore-scripts'
)
Invoke-SetupStep 'Install the Electron binary' $node.Source @(
    (Join-Path $desktop 'node_modules/electron/install.js')
)
if (-not (Test-Path -LiteralPath (Join-Path $desktop 'node_modules/electron/dist/electron.exe') -PathType Leaf)) {
    throw 'The Electron binary is missing. Clear ELECTRON_SKIP_BINARY_DOWNLOAD for desktop setup and run this script again.'
}
Invoke-SetupStep 'Build the desktop app' $pnpm.Source @('--dir', $desktop, 'run', 'build')

if ($InstallLocalModels) {
    $localAIArgs = @((Join-Path $PSScriptRoot 'install-windows-local-ai.py'), '--model-root', $ModelRoot)
    if ($OllamaArchive) { $localAIArgs += @('--archive', $OllamaArchive) }
    Invoke-SetupStep 'Provision local models' $venvPython $localAIArgs
}

Write-Host 'Setup complete. Run .\scripts\start-windows.ps1 from the repository root.' -ForegroundColor Green
