# mptl fork (Q25, Q27): undo install-autostart.ps1.
# Stops and removes the "PixelAgents" task, then stops the server it started
# (only node.exe running this checkout's dist\cli.js). Nothing else is touched;
# ~/.pixel-agents (settings, token, logs) stays.
$ErrorActionPreference = 'Stop'
$name = 'PixelAgents'
$repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$cli = Join-Path $repo 'dist\cli.js'

if (Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue) {
  Stop-ScheduledTask -TaskName $name
  Unregister-ScheduledTask -TaskName $name -Confirm:$false
  Write-Output "Task '$name' removed."
} else {
  Write-Output "Task '$name' was not registered."
}

Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" |
  Where-Object { $_.CommandLine -and $_.CommandLine.Contains($cli) } |
  ForEach-Object {
    Stop-Process -Id $_.ProcessId
    Write-Output "Stopped server pid $($_.ProcessId)."
  }
