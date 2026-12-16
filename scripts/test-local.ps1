<#
.SYNOPSIS
  Starts Shot Director's panel and tests it: in a web browser with a fake module, or in MSFS.

.DESCRIPTION
    pwsh scripts/test-local.ps1                 the preview (fake module) in your browser;
                                                 Enter stops it
    pwsh scripts/test-local.ps1 -Check          the same in headless Edge: clicks through the
                                                 library, Settings and an Inbox import, and saves
                                                 screenshots in out\test-local
    pwsh scripts/test-local.ps1 -Mode Sim       starts MSFS if it isn't running, waits for the
                                                 module and the panel, then runs the checks through
                                                 the Coherent GT debugger (read-only) and saves a
                                                 desktop screenshot
    pwsh scripts/test-local.ps1 -Mode Sim -Build   builds and installs the package first

  The browser preview has buttons above the panel to change what the "simulator" does (parked,
  flying, no flight…) and to drop files in the fake Inbox.

  In the simulator the checks need Dev Mode on (the Coherent GT debugger listens on port 19999),
  a flight loaded and the Shot Director panel opened once from the toolbar. The script never
  closes the simulator: a new module loads only when you restart it.

.PARAMETER Mode
  Browser (default) or Sim.
.PARAMETER Check
  Browser mode: run the automated checks in headless Edge instead of opening your browser.
.PARAMETER Build
  Sim mode: build and install the package first (scripts/build-local.ps1 -Install).
.PARAMETER Out
  Where screenshots and logs go. Default: out\test-local.
#>
[CmdletBinding()]
param(
  [ValidateSet('Browser', 'Sim')]
  [string]$Mode = 'Browser',
  [switch]$Check,
  [switch]$Build,
  [string]$Out
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
if (-not $Out) { $Out = Join-Path $root 'out\test-local' }
New-Item -ItemType Directory -Force $Out | Out-Null

# Not localhost: it can resolve to ::1 first, and the preview listens on IPv4 only.
$previewUrl = 'http://127.0.0.1:5190'
$steamAppId = 1250410 # MSFS 2020 on Steam
$storeApp = 'shell:AppsFolder\Microsoft.FlightSimulator_8wekyb3d8bbwe!App'

function Write-Step([string]$Text) { Write-Host "==> $Text" -ForegroundColor Cyan }

function Get-PnpmCommand {
  if (Get-Command pnpm -ErrorAction SilentlyContinue) { return 'pnpm' }
  $pm = (Get-Content (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).packageManager
  return "npx -y $pm"
}

function Invoke-Smoke([string]$Target) {
  Write-Step "Checks ($Target)"
  # To the host: what a function writes to its output is part of what it returns.
  & node (Join-Path $root 'scripts\panel-smoke.ts') --target $Target --url $previewUrl --out $Out |
    Out-Host
  return $LASTEXITCODE
}

function Test-Url([string]$Url) {
  try {
    Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 2 | Out-Null
    return $true
  } catch { return $false }
}

function Start-Preview {
  if (Test-Url $previewUrl) {
    Write-Host "A preview is already running on ${previewUrl}: using it."
    return $null
  }
  Write-Step "Start the panel preview on $previewUrl"
  $log = Join-Path $Out 'preview-server.log'
  $command = "$(Get-PnpmCommand) --filter @shot-director/panel dev"
  $server = Start-Process -FilePath 'cmd.exe' -ArgumentList '/d', '/c', "$command > `"$log`" 2>&1" `
    -WorkingDirectory $root -WindowStyle Hidden -PassThru
  $deadline = (Get-Date).AddSeconds(90)
  while (-not (Test-Url $previewUrl)) {
    if ($server.HasExited) { throw "The preview stopped: see $log." }
    if ((Get-Date) -gt $deadline) {
      Stop-Preview $server
      throw "The preview did not start in 90 s: see $log."
    }
    Start-Sleep -Milliseconds 500
  }
  return $server
}

function Stop-Preview($Server) {
  if ($null -eq $Server -or $Server.HasExited) { return }
  # cmd.exe runs pnpm, which runs node: stop the whole tree.
  & taskkill.exe /PID $Server.Id /T /F | Out-Null
}

function Get-SimInstall {
  $steam = "$env:APPDATA\Microsoft Flight Simulator"
  $store = "$env:LOCALAPPDATA\Packages\Microsoft.FlightSimulator_8wekyb3d8bbwe"
  if (Test-Path "$steam\UserCfg.opt") {
    return @{ Store = 'Steam'; Log = "$steam\Packages\shot-director\work\shot-director.log" }
  }
  if (Test-Path "$store\LocalCache\UserCfg.opt") {
    return @{
      Store = 'Microsoft Store'
      Log   = "$store\LocalState\packages\shot-director\work\shot-director.log"
    }
  }
  throw 'MSFS 2020 not found (no UserCfg.opt for Steam or the Microsoft Store).'
}

function Save-DesktopScreenshot([string]$File) {
  Add-Type -AssemblyName System.Drawing, System.Windows.Forms
  $bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $bitmap = New-Object System.Drawing.Bitmap $bounds.Width, $bounds.Height
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
  $bitmap.Save($File, [System.Drawing.Imaging.ImageFormat]::Jpeg)
  $graphics.Dispose()
  $bitmap.Dispose()
  Write-Host "      screenshot: $File"
}

Push-Location $root
try {
  if ($Mode -eq 'Browser') {
    $server = Start-Preview
    try {
      if ($Check) {
        exit (Invoke-Smoke 'browser')
      }
      Start-Process $previewUrl
      Write-Host "The preview is open in your browser ($previewUrl). Edits rebuild it: reload the page."
      Read-Host 'Press Enter to stop it' | Out-Null
    } finally {
      Stop-Preview $server
    }
    exit 0
  }

  # ---- Sim
  if ($Build) {
    Write-Step 'Build and install the package'
    & pwsh -NoProfile -File (Join-Path $root 'scripts\build-local.ps1') -Install
    if ($LASTEXITCODE -ne 0) { throw 'The build failed.' }
  }
  $sim = Get-SimInstall
  $running = Get-Process -Name 'FlightSimulator*' -ErrorAction SilentlyContinue
  if ($running) {
    Write-Host "MSFS is running: testing the module it loaded at its start."
    if ($Build) { Write-Warning 'A new module loads only when the simulator restarts.' }
  } else {
    Write-Step "Start MSFS 2020 ($($sim.Store))"
    $started = Get-Date
    if ($sim.Store -eq 'Steam') { Start-Process "steam://rungameid/$steamAppId" } else { Start-Process $storeApp }
    Write-Host 'Waiting for the Shot Director module (the simulator takes a few minutes to start)…'
    $deadline = $started.AddMinutes(15)
    while ($true) {
      if ((Test-Path $sim.Log) -and (Get-Item $sim.Log).LastWriteTime -gt $started -and
          (Select-String -Path $sim.Log -Pattern 'SimConnect ready' -Quiet)) { break }
      if ((Get-Date) -gt $deadline) { throw "The module did not start in 15 minutes: see $($sim.Log)." }
      Start-Sleep -Seconds 5
    }
  }
  if (Test-Path $sim.Log) {
    Select-String -Path $sim.Log -Pattern 'starting \(' | Select-Object -Last 1 |
      ForEach-Object { Write-Host "Module: $($_.Line.Trim())" }
  }

  Write-Step 'Wait for the panel'
  $hinted = $false
  $deadline = (Get-Date).AddMinutes(20)
  while ($true) {
    try {
      $pages = Invoke-RestMethod -Uri 'http://127.0.0.1:19999/pagelist.json' -TimeoutSec 2
      if ($pages | Where-Object { $_.url -like '*InGamePanels/ShotDirector/*' }) { break }
    } catch { }
    if (-not $hinted) {
      Write-Host 'Load a flight and open Shot Director from the toolbar. The checks need Dev Mode on.'
      $hinted = $true
    }
    if ((Get-Date) -gt $deadline) { throw 'The Shot Director panel did not appear in 20 minutes.' }
    Start-Sleep -Seconds 3
  }
  $code = Invoke-Smoke 'sim'
  Save-DesktopScreenshot (Join-Path $Out 'sim.jpg')
  exit $code
} finally {
  Pop-Location
}
