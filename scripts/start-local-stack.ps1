# Local demo launcher: resets the synthetic serviceflow DB, ensures Redis (6379) is available,
# then starts isolated MySQL (3307), the Spring Boot backend (18080) and FastMCP (8765).
# Ctrl+C / stop-local-stack.ps1 stops MySQL/backend/MCP; the Redis container remains available.
# For frontend development, run this in one terminal and `npm.cmd run dev` in frontend/.
$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$logs = Join-Path $projectRoot 'logs'
New-Item -ItemType Directory -Path $logs -Force | Out-Null
$python = Join-Path $projectRoot '.venv\Scripts\python.exe'
$serverDir = Join-Path $projectRoot 'mcp-servers\data-tools'
$jar = Join-Path $projectRoot 'backend\target\serviceflow-backend-0.0.1-SNAPSHOT.jar'
$dbRoot = Join-Path $projectRoot '.localmysql'
$dbData = Join-Path $dbRoot 'data'
$mysqlBase = 'C:\Program Files\MySQL\MySQL Server 8.0'
$mysqldExe = Join-Path $mysqlBase 'bin\mysqld.exe'
$mysqlExe = Join-Path $mysqlBase 'bin\mysql.exe'
$mysqladminExe = Join-Path $mysqlBase 'bin\mysqladmin.exe'
$BackendPort = 18080
$McpPort = 8765
$DbPort = 3307
$stopFile = Join-Path $logs 'dev-stack.stop'
$readyFile = Join-Path $logs 'dev-stack.ready'
Remove-Item -LiteralPath $stopFile,$readyFile -ErrorAction SilentlyContinue

foreach ($port in @($BackendPort, $McpPort, $DbPort)) {
    if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) {
        throw "Port $port is already in use. Stop the running stack first (scripts\stop-local-stack.ps1) or another process."
    }
}

if (-not $env:DEEPSEEK_API_KEY) {
    $userKey = [Environment]::GetEnvironmentVariable('DEEPSEEK_API_KEY', 'User')
    if ($userKey) { $env:DEEPSEEK_API_KEY = $userKey }
}
if (-not $env:DEEPSEEK_API_KEY) { throw 'DEEPSEEK_API_KEY missing' }

function Wait-Port([int]$Port, [int]$TimeoutSeconds) {
    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    while ($sw.Elapsed.TotalSeconds -lt $TimeoutSeconds) {
        try { $c = New-Object System.Net.Sockets.TcpClient; $c.Connect('127.0.0.1', $Port); $c.Close(); return $true } catch { Start-Sleep -Milliseconds 300 }
    }
    return $false
}

function New-LocalSecret {
    $bytes = [byte[]]::new(32)
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    return ([BitConverter]::ToString($bytes)).Replace('-', '')
}

# Local runs generate fresh secrets instead of relying on checked-in defaults.
$dbPassword = New-LocalSecret
$env:SERVICEFLOW_DB_PASSWORD = $dbPassword
$env:SERVICEFLOW_JWT_SECRET = New-LocalSecret
$env:SERVICEFLOW_INTERNAL_TOKEN = New-LocalSecret

# Redis is required for the slot cache and rate limits. Start a local container if possible;
# the backend gracefully falls back to DB/local windows if Docker/Redis is unavailable.
if (-not (Get-NetTCPConnection -LocalPort 6379 -State Listen -ErrorAction SilentlyContinue)) {
    if (Get-Command docker -ErrorAction SilentlyContinue) {
        try {
            $existingRedis = & docker ps -a --filter 'name=^/serviceflow-redis-dev$' --format '{{.Names}}' 2>$null
            if ($existingRedis -contains 'serviceflow-redis-dev') {
                & docker start serviceflow-redis-dev *> $null
            } else {
                & docker run -d --name serviceflow-redis-dev -p 6379:6379 redis:7-alpine *> $null
            }
        } catch {
            Write-Warning "Could not start Redis container; Redis features will use graceful fallback."
        }
        if (Wait-Port 6379 20) {
            Write-Output 'REDIS_READY localhost:6379'
        } else {
            Write-Warning "Redis is still unavailable; Redis features will use graceful fallback."
        }
    } else {
        Write-Warning "Docker/Redis not found; Redis features will use graceful fallback."
    }
}

$trust = 'D:\java\OpenJDK8U-jdk_x64_windows_hotspot_8u492b09\jdk8u492-b09\jre\lib\security\cacerts'
$tlsArgs = @()
if (Test-Path -LiteralPath $trust) { $tlsArgs = @("-Djavax.net.ssl.trustStore=$trust", '-Djavax.net.ssl.trustStorePassword=changeit') }

$mysqld = $null; $backend = $null; $mcp = $null
try {
    $mysqlErr = Join-Path $logs 'dev-mysqld.err.log'
    $mysqlArgs = "--no-defaults --basedir=`"$mysqlBase`" --datadir=`"$dbData`" --port=$DbPort --bind-address=127.0.0.1 --mysqlx-port=33070 --log-error=`"$mysqlErr`" --pid-file=`"$(Join-Path $dbRoot 'mysqld.pid')`""
    $mysqld = Start-Process -FilePath $mysqldExe -ArgumentList $mysqlArgs -PassThru -WindowStyle Hidden
    if (-not (Wait-Port $DbPort 45)) { throw 'mysql did not start' }

    $resetSql = "DROP DATABASE IF EXISTS serviceflow; CREATE DATABASE serviceflow CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci; CREATE USER IF NOT EXISTS 'serviceflow'@'%' IDENTIFIED BY '$dbPassword'; ALTER USER 'serviceflow'@'%' IDENTIFIED BY '$dbPassword'; GRANT ALL PRIVILEGES ON serviceflow.* TO 'serviceflow'@'%'; FLUSH PRIVILEGES;"
    & $mysqlExe -h 127.0.0.1 -P $DbPort -u root -e $resetSql
    if ($LASTEXITCODE -ne 0) { throw 'db reset failed' }

    # Clear ServiceFlow Redis cache/rate keys after dropping the synthetic DB.
    if (Get-Command docker -ErrorAction SilentlyContinue) {
        try {
            $redisContainers = @(& docker ps --filter 'publish=6379' --format '{{.Names}}' 2>$null)
            if ($redisContainers.Count -gt 0) {
                $redisContainer = $redisContainers[0]
                foreach ($pattern in @('serviceflow:slots:*', 'serviceflow:rate:*')) {
                    $redisKeys = @(& docker exec $redisContainer redis-cli --scan --pattern $pattern 2>$null)
                    foreach ($redisKey in $redisKeys) {
                        if ($redisKey) { & docker exec $redisContainer redis-cli DEL $redisKey *> $null }
                    }
                }
            }
        } catch { Write-Warning 'Could not clear ServiceFlow Redis keys; cache TTL will expire them.' }
    }

    $env:SERVICEFLOW_DB_URL = "jdbc:mysql://127.0.0.1:$DbPort/serviceflow?useUnicode=true&characterEncoding=utf8&useSSL=false&allowPublicKeyRetrieval=true&serverTimezone=Asia/Shanghai"
    $backendArgs = @(); $backendArgs += $tlsArgs; $backendArgs += @('-jar', $jar, "--server.port=$BackendPort")
    $backend = Start-Process -FilePath 'java' -ArgumentList $backendArgs -WorkingDirectory (Join-Path $projectRoot 'backend') -PassThru -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logs 'dev-backend.out.log') -RedirectStandardError (Join-Path $logs 'dev-backend.err.log')
    $up = $false
    for ($i = 0; $i -lt 120; $i++) {
        if ($backend.HasExited) { throw 'backend exited early' }
        try { $h = Invoke-RestMethod -Uri "http://127.0.0.1:$BackendPort/actuator/health" -TimeoutSec 2; if ($h.status -eq 'UP') { $up = $true; break } } catch { Start-Sleep -Milliseconds 500 }
    }
    if (-not $up) { throw 'backend not healthy' }

    $env:SERVICEFLOW_API_BASE_URL = "http://127.0.0.1:$BackendPort"
    $env:SERVICEFLOW_API_TIMEOUT_SECONDS = '10'
    $env:SERVICEFLOW_MCP_PORT = "$McpPort"
    $env:SERVICEFLOW_MCP_HOST = '127.0.0.1'
    $mcp = Start-Process -FilePath $python -ArgumentList 'server.py' -WorkingDirectory $serverDir -PassThru -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logs 'dev-mcp.out.log') -RedirectStandardError (Join-Path $logs 'dev-mcp.err.log')
    if (-not (Wait-Port $McpPort 30)) { throw 'mcp did not start' }

    @{ mysql = $mysqld.Id; backend = $backend.Id; mcp = $mcp.Id; startedAt = (Get-Date).ToString('o') } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $logs 'dev-stack.pids.json') -Encoding UTF8
    Set-Content -LiteralPath $readyFile -Value 'ready'
    Write-Output "DEV_STACK_READY backend=$BackendPort mcp=$McpPort db=$DbPort (Ctrl+C to stop; or run scripts\stop-local-stack.ps1)"

    while (-not (Test-Path -LiteralPath $stopFile)) { Start-Sleep -Milliseconds 700 }
}
finally {
    if ($mcp -and -not $mcp.HasExited) { try { Stop-Process -Id $mcp.Id -Force -ErrorAction SilentlyContinue } catch {} }
    if ($backend -and -not $backend.HasExited) { try { Stop-Process -Id $backend.Id -Force -ErrorAction SilentlyContinue } catch {} }
    if ($mysqld -and -not $mysqld.HasExited) {
        try { & $mysqladminExe -h 127.0.0.1 -P $DbPort -u root shutdown 2>$null | Out-Null } catch {}
        Start-Sleep -Milliseconds 800
        if (-not $mysqld.HasExited) { try { Stop-Process -Id $mysqld.Id -Force -ErrorAction SilentlyContinue } catch {} }
    }
    Write-Output 'DEV_STACK_STOPPED'
}
