# Mantém o PMBr no ar: sobe o Postgres (Docker) e roda `npm run dev`, reiniciando se cair.
# Watchdog: confere web (5173), API (4000) e MCP (4100) a cada 30 s; 3 falhas seguidas → reinicia tudo
# (o concurrently não encerra quando só um dos processos morre).
# Usado pela tarefa agendada "PMBr" (veja scripts/install-service.ps1). Logs em %LOCALAPPDATA%\PMBr\logs.
$ErrorActionPreference = "Continue"
$root = Split-Path -Parent $PSScriptRoot
$logDir = Join-Path $env:LOCALAPPDATA "PMBr\logs"
New-Item -ItemType Directory -Force $logDir | Out-Null
$log = Join-Path $logDir "service.log"
$out = Join-Path $logDir "dev.log"
$err = Join-Path $logDir "dev.err.log"
$health = "http://localhost:5173/", "http://127.0.0.1:4000/api/health", "http://127.0.0.1:4100/health"

function Write-Log($msg) { "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] $msg" | Out-File $log -Append -Encoding utf8 }

function Test-Healthy {
  foreach ($u in $health) {
    try { Invoke-WebRequest $u -UseBasicParsing -TimeoutSec 10 | Out-Null } catch { return $false }
  }
  return $true
}

function Stop-Ports {
  Get-NetTCPConnection -State Listen -LocalPort 4000, 4100, 5173 -ErrorAction SilentlyContinue |
    ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
}

function Find-DockerDesktop {
  $cli = (Get-Command docker -ErrorAction SilentlyContinue).Source # ...\resources\bin\docker.exe
  $paths = @()
  if ($cli) { $paths += Join-Path (Split-Path (Split-Path (Split-Path $cli))) "Docker Desktop.exe" }
  $paths += "$env:ProgramFiles\Docker\Docker\Docker Desktop.exe"
  $paths | Where-Object { Test-Path $_ } | Select-Object -First 1
}

# Sobe o Postgres e só retorna quando ele está saudável. Se o Docker Desktop não estiver aberto
# (a inicialização automática dele pode estar desligada), abre ele. Sem banco, não sobe o npm:
# a API responderia 500 no /api/health e o watchdog ficaria reiniciando tudo em loop.
function Wait-Db {
  $launched = $false
  for ($n = 0; ; $n++) {
    $o = cmd /c "docker compose up -d --wait db 2>&1"
    if ($LASTEXITCODE -eq 0) { if ($n -gt 0) { Write-Log "banco no ar" }; return }
    if ($n -eq 0) { $o | Out-File $log -Append -Encoding utf8 }
    if (-not $launched -and -not (Get-Process "Docker Desktop" -ErrorAction SilentlyContinue)) {
      $exe = Find-DockerDesktop
      if ($exe) { Write-Log "Docker Desktop fechado; abrindo $exe"; Start-Process $exe } else { Write-Log "Docker Desktop não encontrado" }
      $launched = $true
    }
    if ($n % 12 -eq 0) { Write-Log "aguardando o Docker/banco..." }
    Start-Sleep 5
  }
}

Set-Location $root
Write-Log "iniciando em $root"

while ($true) {
  Wait-Db
  # já está rodando (ex.: `npm run dev` aberto manualmente)? não duplica; só observa
  if (Get-NetTCPConnection -State Listen -LocalPort 4000, 5173 -ErrorAction SilentlyContinue) {
    Start-Sleep 30
    continue
  }

  foreach ($f in $out, $err) { if ((Test-Path $f) -and (Get-Item $f).Length -gt 5MB) { Move-Item $f "$f.old" -Force } }
  Write-Log "npm run dev"
  $p = Start-Process npm.cmd -ArgumentList "run", "dev" -WorkingDirectory $root -WindowStyle Hidden `
    -RedirectStandardOutput $out -RedirectStandardError $err -PassThru

  Start-Sleep 60 # tempo para subir
  $fails = 0
  while (-not $p.HasExited) {
    if (Test-Healthy) { $fails = 0 } else { $fails++ }
    if ($fails -ge 3) {
      Write-Log "watchdog: serviço sem resposta; reiniciando"
      taskkill /T /F /PID $p.Id 2>&1 | Out-Null
      Stop-Ports
      break
    }
    Start-Sleep 30
  }
  Write-Log "npm run dev terminou; reiniciando em 5 s"
  Stop-Ports
  Start-Sleep 5
}
