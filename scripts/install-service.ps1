# Registra a tarefa agendada "PMBr": sobe o PMBr no logon do Windows e o mantém no ar.
#   Instalar:  powershell -File scripts/install-service.ps1
#   Remover:   powershell -File scripts/install-service.ps1 -Uninstall
# Logs: %LOCALAPPDATA%\PMBr\logs\pmbr.log
param([switch]$Uninstall)
$name = "PMBr"
$script = Join-Path $PSScriptRoot "pmbr-service.ps1"

function Stop-PMBr {
  Stop-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
  # encerra os processos do dev server (API, web e MCP) pelas portas
  Get-NetTCPConnection -State Listen -LocalPort 4000, 4100, 5173 -ErrorAction SilentlyContinue |
    ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
}

if ($Uninstall) {
  Stop-PMBr
  Unregister-ScheduledTask -TaskName $name -Confirm:$false -ErrorAction SilentlyContinue
  Write-Output "Tarefa '$name' removida."
  return
}

# conhost --headless: com o Windows Terminal como terminal padrão, -WindowStyle Hidden não esconde a
# janela (fica um PowerShell vazio aberto no logon). Sem console visível, nem o script nem os filhos.
$action = New-ScheduledTaskAction -Execute "conhost.exe" `
  -Argument "--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$script`""
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings `
  -Description "Mantém o PMBr (API, web e MCP) rodando" -Force | Out-Null
Write-Output "Tarefa '$name' registrada: inicia no logon e reinicia se cair."
