# mptl fork (Q25, Q27): keeps the Pixel Agents server running on Windows.
# Started hidden by the "PixelAgents" Task Scheduler task at logon
# (install-autostart.ps1). Runs dist/cli.js from this checkout without a
# window and starts it again 10 s after it stops.
# Log: ~/.pixel-agents/server-windows.log (+ .out / .err of the latest run).
param([int]$Port = 3300)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$logDir = Join-Path $HOME '.pixel-agents'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$log = Join-Path $logDir 'server-windows.log'
$node = (Get-Command node.exe).Source
$cli = Join-Path $repo 'dist\cli.js'

while ($true) {
  "[$(Get-Date -Format o)] start $cli --port $Port" | Out-File -Append -Encoding utf8 $log
  $p = Start-Process -FilePath $node -ArgumentList @("`"$cli`"", '--port', "$Port") `
    -WorkingDirectory $repo -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput "$log.out" -RedirectStandardError "$log.err"
  $p.WaitForExit()
  "[$(Get-Date -Format o)] exit $($p.ExitCode); start again in 10 s" | Out-File -Append -Encoding utf8 $log
  Start-Sleep -Seconds 10
}
