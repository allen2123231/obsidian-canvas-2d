param(
  [string]$AdbPath = "C:\Users\tyall\.gemini\antigravity\scratch\platform-tools\adb.exe",
  [string]$VaultPath = "/sdcard/Documents/McpToolkit",
  [switch]$SkipBuild,
  [switch]$RestartObsidian
)

$ErrorActionPreference = "Stop"

if (-not $SkipBuild) {
  Write-Host "[1/3] Building production bundle..." -ForegroundColor Cyan
  & npm.cmd run build
}

if (-not (Test-Path $AdbPath)) {
  $cmd = Get-Command adb -ErrorAction SilentlyContinue
  if ($cmd) {
    $AdbPath = $cmd.Source
  } else {
    throw "ADB not found at '$AdbPath' and not in PATH."
  }
}

$pluginDir = "$VaultPath/.obsidian/plugins/obsidian-canvas-2d"
Write-Host "[2/3] Deploying to $pluginDir ..." -ForegroundColor Cyan

& $AdbPath shell "mkdir -p '$pluginDir'"
& $AdbPath push main.js "$pluginDir/main.js"
& $AdbPath push manifest.json "$pluginDir/manifest.json"
& $AdbPath push styles.css "$pluginDir/styles.css"

if ($RestartObsidian) {
  Write-Host "[3/3] Restarting Obsidian on tablet..." -ForegroundColor Cyan
  & $AdbPath shell "am force-stop md.obsidian; sleep 0.6; monkey -p md.obsidian -c android.intent.category.LAUNCHER 1"
}

Write-Host "Deploy complete!" -ForegroundColor Green
