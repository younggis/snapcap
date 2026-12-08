# SnapCap multi-monitor policy end-to-end acceptance (real UI over WebView2 CDP).
#
# Verifies that the "full screen" capture respects capture.multi_monitor:
#   - per-monitor (default): captures only the current display (app window's screen)
#   - virtual: captures the whole virtual desktop
#
# Usage:
#   powershell -ExecutionPolicy Bypass -File tests\acceptance\e2e_display.ps1
param(
  [string]$Exe = '',
  [string]$Repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path,
  [int]$Port = 0,
  [string]$Mode = 'per-monitor'
)

$ErrorActionPreference = 'Stop'
if (-not $Exe) { $Exe = Join-Path $Repo 'releases\snapcap.exe' }
if (-not (Test-Path $Exe)) { throw "SnapCap executable not found: $Exe" }
$Exe = (Resolve-Path $Exe).Path
$flowScript = Join-Path $PSScriptRoot 'cdp_display_flow.mjs'
if (-not (Test-Path $flowScript)) { throw "missing $flowScript" }
$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) { throw 'node not found in PATH (required for the CDP driver)' }
if ($Mode -notin @('per-monitor', 'virtual')) { throw "invalid Mode: $Mode" }

$work = Join-Path $env:TEMP ('snapcap-display-e2e-' + [guid]::NewGuid().ToString('N'))
$configDir = Join-Path $work 'config'
$outputDir = Join-Path $work 'out'
New-Item -ItemType Directory -Force -Path $configDir, $outputDir | Out-Null
$settingsJson = @{
  capture = @{ multi_monitor = $Mode }
  paths   = @{ output_dir = $outputDir }
} | ConvertTo-Json -Depth 4
[System.IO.File]::WriteAllText(
  (Join-Path $configDir 'settings.json'), $settingsJson,
  (New-Object System.Text.UTF8Encoding($false))
)
# 显式指定模式即代表“用户已选择”：预先写入一次性迁移标记，避免旧默认值迁移覆盖本测试的设置。
[System.IO.File]::WriteAllText((Join-Path $configDir 'multimon_v2.migrated'), '1')

if ($Port -le 0) {
  $listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, 0)
  $listener.Start()
  $Port = ([System.Net.IPEndPoint]$listener.LocalEndpoint).Port
  $listener.Stop()
}

$app = $null
$ok = $false
$oldCdp = $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS
$oldConfig = $env:SNAPCAP_CONFIG_DIR
try {
  Get-Process snapcap -ErrorAction SilentlyContinue |
    Where-Object { $_.Path -eq $Exe } |
    Stop-Process -Force -ErrorAction SilentlyContinue

  $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = "--remote-debugging-port=$Port"
  $env:SNAPCAP_CONFIG_DIR = $configDir
  $app = Start-Process -FilePath $Exe -PassThru `
    -RedirectStandardOutput (Join-Path $work 'app.out') `
    -RedirectStandardError (Join-Path $work 'app.err')

  $deadline = (Get-Date).AddSeconds(40)
  while ($true) {
    try { $null = Invoke-RestMethod "http://127.0.0.1:$Port/json/list" -TimeoutSec 2; break }
    catch {
      if ((Get-Date) -gt $deadline) { throw "WebView2 CDP did not start on port ${Port}" }
      Start-Sleep -Milliseconds 250
    }
  }

  & $node.Source $flowScript $Port $Mode $outputDir
  if ($LASTEXITCODE -ne 0) { throw "CDP display flow failed with exit code $LASTEXITCODE" }

  $ok = $true
  Write-Output 'RESULT: PASS'
} catch {
  Write-Output "RESULT: FAIL - $($_.Exception.Message)"
  Write-Output "WORKDIR $work"
  exit 1
} finally {
  if ($app -and (Get-Process -Id $app.Id -ErrorAction SilentlyContinue)) {
    Stop-Process -Id $app.Id -Force -ErrorAction SilentlyContinue
  }
  if ($null -eq $oldCdp) { Remove-Item Env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS -ErrorAction SilentlyContinue }
  else { $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = $oldCdp }
  if ($null -eq $oldConfig) { Remove-Item Env:SNAPCAP_CONFIG_DIR -ErrorAction SilentlyContinue }
  else { $env:SNAPCAP_CONFIG_DIR = $oldConfig }
  if ($ok) { Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue }
}
