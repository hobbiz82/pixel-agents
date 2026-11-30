# mptl fork (Q25, Q27): start Pixel Agents on the Surface at every logon.
# Registers one Task Scheduler task "PixelAgents" under the current user (no
# admin rights, no stored password) that runs run-hidden.ps1 hidden, then
# starts it now. Running it again replaces the task (idempotent).
# Undo: uninstall-autostart.ps1 in this folder.
$ErrorActionPreference = 'Stop'
$name = 'PixelAgents'
$user = "$env:USERDOMAIN\$env:USERNAME"
$runner = Join-Path $PSScriptRoot 'run-hidden.ps1'
$repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)

if (-not (Test-Path (Join-Path $repo 'dist\cli.js'))) {
  throw "dist\cli.js is missing: build first (npm run compile in $repo)."
}

$action = New-ScheduledTaskAction -Execute 'powershell.exe' `
  -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$runner`""
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $user
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited

Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings `
  -Principal $principal -Description 'Pixel Agents server (mptl fork), port 3300' -Force | Out-Null
Start-ScheduledTask -TaskName $name
Write-Output "Task '$name' registered and started. Health: http://127.0.0.1:3300/api/health"
