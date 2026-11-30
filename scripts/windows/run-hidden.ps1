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

function Test-Server {
  try {
    $null = Invoke-WebRequest "http://127.0.0.1:$Port/api/health" -UseBasicParsing -TimeoutSec 3
    return $true
  } catch {
    return $false
  }
}

while ($true) {
  # A server left running by an earlier runner (this one was killed, its
  # node child was not): watch it instead of starting a second one.
  if (Test-Server) {
    Start-Sleep -Seconds 30
    continue
  }
  "[$(Get-Date -Format o)] start $cli --port $Port" | Out-File -Append -Encoding utf8 $log
  # --use-system-ca: trust the Windows certificate store. On the Surface the
  # HTTPS chain to api.anthropic.com ends in a root only Windows knows, so
  # Node's own list refused it (SELF_SIGNED_CERT_IN_CHAIN, 01/12).
  $p = Start-Process -FilePath $node -ArgumentList @('--use-system-ca', "`"$cli`"", '--port', "$Port") `
    -WorkingDirectory $repo -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput "$log.out" -RedirectStandardError "$log.err"
  $p.WaitForExit()
  "[$(Get-Date -Format o)] exit $($p.ExitCode); start again in 10 s" | Out-File -Append -Encoding utf8 $log
  Start-Sleep -Seconds 10
}
