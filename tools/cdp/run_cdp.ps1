param([string]$Name, [int]$Port = 9451, [int]$W = 1280, [int]$H = 800)
# Запуск CDP-сценария из tools/cdp: powershell -NoProfile -ExecutionPolicy Bypass -File tools/cdp/run_cdp.ps1 studio
# Профиль Chrome создаётся во временной папке и удаляется после прогона; лог — в tools/cdp/out/.
[Console]::OutputEncoding=[Text.Encoding]::UTF8
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$scenario = Join-Path $here ($Name + ".mjs")
if (-not (Test-Path $scenario)) { Write-Error "Сценарий не найден: $Name"; exit 1 }
$outDir = Join-Path $here "out"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
$chrome = "C:\Program Files\Google\Chrome\Application\chrome.exe"
if (-not (Test-Path $chrome)) {
  foreach ($c in @("C:\Program Files (x86)\Google\Chrome\Application\chrome.exe", "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe")) {
    if (Test-Path $c) { $chrome = $c; break }
  }
}
$tmp = Join-Path $env:TEMP ("krokopata_cdp_" + $Name)
if (Test-Path $tmp) { Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue }
$log = Join-Path $outDir ($Name + "_log.txt")
$p = Start-Process -FilePath $chrome -ArgumentList "--headless=new","--remote-debugging-port=$Port","--user-data-dir=$tmp","--window-size=$W,$H","--no-first-run","--autoplay-policy=no-user-gesture-required","about:blank" -PassThru
Start-Sleep -Seconds 2
$env:CDP_PORT = "$Port"
node --experimental-websocket (Join-Path $here "cdp-runner.mjs") $scenario *> $log
Stop-Process -Id $($p.Id) -Force -ErrorAction SilentlyContinue
try { Wait-Process -Id $($p.Id) -Timeout 3 -ErrorAction SilentlyContinue } catch {}
Start-Sleep -Milliseconds 400
for ($i = 0; $i -lt 4; $i++) {
  Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
  if (-not (Test-Path $tmp)) { break }
  Start-Sleep -Milliseconds 500
}
Get-Content $log -Encoding UTF8 -Tail 25
Write-Output ("DONE_" + $Name)
