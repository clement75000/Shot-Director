<#
.SYNOPSIS
  Builds Shot Director on a Windows development PC (the panel, the WASM module and the package),
  and optionally installs it in the simulator's Community folder.

.DESCRIPTION
  The module is compiled with the MSFS SDK's own clang (WASM\llvm\bin), through wasm/build-wasm.sh
  run by Git Bash, so the compiler flags stay in one place. CI builds with clang 17 instead.

    pwsh scripts/build-local.ps1                  build out\shot-director-<version>.zip
    pwsh scripts/build-local.ps1 -Install         ...and replace Community\shot-director
    pwsh scripts/build-local.ps1 -SkipWasm        panel only (reuses wasm\build\wasm\shot-director.wasm)

  The simulator loads a new module only at startup: after -Install with a module change, restart it.

.PARAMETER Version
  Package version. Default: the version in package.json with "-local" (e.g. 0.1.0-local).
.PARAMETER Install
  Replace <Community>\shot-director with the built package.
.PARAMETER Community
  The Community folder. Default: read from the simulator's UserCfg.opt (Steam or MS Store).
.PARAMETER Sdk
  The MSFS SDK root. Default: $env:MSFS_SDK, else C:\MSFS SDK.
.PARAMETER SkipWasm
  Don't rebuild the module.
#>
[CmdletBinding()]
param(
  [string]$Version,
  [switch]$Install,
  [string]$Community,
  [string]$Sdk = $(if ($env:MSFS_SDK) { $env:MSFS_SDK } else { 'C:\MSFS SDK' }),
  [switch]$SkipWasm
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

function Invoke-Step([string]$Title, [scriptblock]$Action) {
  Write-Host "==> $Title" -ForegroundColor Cyan
  & $Action
  if ($LASTEXITCODE -ne 0) { throw "$Title failed (exit code $LASTEXITCODE)." }
}

function Find-GitBash {
  # Not the bash on PATH: on Windows that can be WSL's, which can't see this checkout's tools.
  $git = (Get-Command git -ErrorAction SilentlyContinue).Source
  if ($git) {
    $bash = Join-Path (Split-Path (Split-Path $git)) 'bin\bash.exe'
    if (Test-Path $bash) { return $bash }
  }
  foreach ($candidate in "$env:ProgramFiles\Git\bin\bash.exe", "${env:ProgramFiles(x86)}\Git\bin\bash.exe") {
    if (Test-Path $candidate) { return $candidate }
  }
  throw 'Git Bash not found: install Git for Windows.'
}

function Find-Community {
  $configs = @(
    "$env:APPDATA\Microsoft Flight Simulator\UserCfg.opt",
    "$env:LOCALAPPDATA\Packages\Microsoft.FlightSimulator_8wekyb3d8bbwe\LocalCache\UserCfg.opt"
  )
  foreach ($config in $configs) {
    if (-not (Test-Path $config)) { continue }
    $line = Select-String -Path $config -Pattern '^\s*InstalledPackagesPath\s+"(.+)"' | Select-Object -First 1
    if ($line) { return Join-Path $line.Matches[0].Groups[1].Value 'Community' }
  }
  throw 'Community folder not found in UserCfg.opt: pass -Community <path>.'
}

if (-not $Version) {
  $Version = (Get-Content (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).version + '-local'
}
$pnpm = if (Get-Command pnpm -ErrorAction SilentlyContinue) { 'pnpm' } else { 'npx' }
$pnpmArgs = if ($pnpm -eq 'npx') {
  @('-y', (Get-Content (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).packageManager)
} else { @() }

Push-Location $root
try {
  Invoke-Step 'Build the panel' { & $pnpm @pnpmArgs build }

  if (-not $SkipWasm) {
    $llvm = Join-Path $Sdk 'WASM\llvm\bin'
    if (-not (Test-Path (Join-Path $llvm 'clang-cl.exe'))) {
      throw "The SDK's clang was not found in ${llvm}: install the MSFS SDK, or pass -Sdk <path>."
    }
    $bash = Find-GitBash
    # Forward slashes: the paths go through bash to the SDK's clang.
    $env:MSFS_SDK = $Sdk.TrimEnd('\', '/') -replace '\\', '/'
    $env:CLANG = (Join-Path $llvm 'clang-cl.exe') -replace '\\', '/'
    $env:WASM_LD = (Join-Path $llvm 'wasm-ld.exe') -replace '\\', '/'
    Invoke-Step 'Build the WASM module (MSFS SDK clang)' { & $bash wasm/build-wasm.sh $Version }
  }

  Invoke-Step "Assemble package $Version" { & $pnpm @pnpmArgs package --version $Version }
  $package = Join-Path $root 'out\package\shot-director'
  Write-Host "Package: out\shot-director-$Version.zip" -ForegroundColor Green

  if ($Install) {
    if (-not $Community) { $Community = Find-Community }
    $target = Join-Path $Community 'shot-director'
    if (Get-Process -Name 'FlightSimulator*' -ErrorAction SilentlyContinue) {
      Write-Warning 'The simulator is running: a new module loads only after a restart.'
    }
    if (Test-Path $target) { Remove-Item -Recurse -Force $target }
    Copy-Item -Recurse $package $target
    Write-Host "Installed: $target" -ForegroundColor Green
  }
} finally {
  Pop-Location
}
