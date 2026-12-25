param(
    [int]$BackendPort = 18080,
    [int]$McpPort = 8765,
    [int]$DbPort = 3307,
    [ValidateSet('e2e', 'eval')]
    [string]$Suite = 'e2e'
)

# M3 end-to-end verification with the real DeepSeek model:
#   isolated MySQL -> Spring Boot backend (+ DeepSeek Agent + LangChain4j)
#   -> Python FastMCP tool server -> conversation API -> persisted agent traces.
#
# Requires:
#   - built backend jar and project .venv
#   - DEEPSEEK_API_KEY in the process env or the Windows User environment
#   - MySQL 8 binaries and Java
# The API key is read into the child process environment only and is never printed.

$ErrorActionPreference = 'Stop'

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$python = Join-Path $projectRoot '.venv\Scripts\python.exe'
$serverDir = Join-Path $projectRoot 'mcp-servers\data-tools'
$jar = Join-Path $projectRoot 'backend\target\serviceflow-backend-0.0.1-SNAPSHOT.jar'
$logDir = Join-Path $projectRoot 'logs'
$suiteScript = if ($Suite -eq 'eval') { 'eval_m3.py' } else { 'm3_e2e.py' }
$e2eScript = Join-Path $PSScriptRoot $suiteScript
$dbRoot = Join-Path $projectRoot '.localmysql'
$dbData = Join-Path $dbRoot 'data'
$mysqlBase = 'C:\Program Files\MySQL\MySQL Server 8.0'
if ($env:MYSQL_HOME) { $mysqlBase = $env:MYSQL_HOME }
$mysqldExe = Join-Path $mysqlBase 'bin\mysqld.exe'
$mysqlExe = Join-Path $mysqlBase 'bin\mysql.exe'
$mysqladminExe = Join-Path $mysqlBase 'bin\mysqladmin.exe'

if (-not (Test-Path -LiteralPath $python)) { throw "Python venv not found: $python" }
if (-not (Test-Path -LiteralPath $jar)) {
    throw "Backend jar not found: $jar. Build it with Maven first (see README)."
}
if (-not (Test-Path -LiteralPath $mysqldExe)) {
    throw "MySQL server binary not found: $mysqldExe. Set MYSQL_HOME or edit this script."
}

# The running DSH process may not have inherited the newly-set user variable yet.
if (-not $env:DEEPSEEK_API_KEY) {
    $userKey = [Environment]::GetEnvironmentVariable('DEEPSEEK_API_KEY', 'User')
    if ($userKey) { $env:DEEPSEEK_API_KEY = $userKey }
}
if (-not $env:DEEPSEEK_API_KEY) {
    throw "DEEPSEEK_API_KEY is not set. Add it as a Windows User environment variable and restart DSH, or set it for this process."
}

$trustStore = 'D:\java\OpenJDK8U-jdk_x64_windows_hotspot_8u492b09\jdk8u492-b09\jre\lib\security\cacerts'
if ($env:SERVICEFLOW_TRUSTSTORE) { $trustStore = $env:SERVICEFLOW_TRUSTSTORE }
$javaTlsArgs = @()
if (Test-Path -LiteralPath $trustStore) {
    $javaTlsArgs = @("-Djavax.net.ssl.trustStore=$trustStore", '-Djavax.net.ssl.trustStorePassword=changeit')
}

New-Item -ItemType Directory -Path $logDir -Force | Out-Null
New-Item -ItemType Directory -Path $dbRoot -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $dbRoot 'logs') -Force | Out-Null

foreach ($port in @($BackendPort, $McpPort, $DbPort)) {
    if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) {
        throw "Port $port is already in use. Stop the existing process or pass another port."
    }
}

function Wait-Port {
    param([int]$Port, [int]$TimeoutSeconds)
    $stopwatch = [System.Diagnostics.Stopwatch]::StartNew()
    while ($stopwatch.Elapsed.TotalSeconds -lt $TimeoutSeconds) {
        try {
            $client = New-Object System.Net.Sockets.TcpClient
            $client.Connect('127.0.0.1', $Port)
            $client.Close()
            return $true
        }
        catch { Start-Sleep -Milliseconds 400 }
    }
    return $false
}

function Wait-Health {
    param([string]$Url, [int]$TimeoutSeconds)
    $stopwatch = [System.Diagnostics.Stopwatch]::StartNew()
    while ($stopwatch.Elapsed.TotalSeconds -lt $TimeoutSeconds) {
        try {
            $health = Invoke-RestMethod -Uri $Url -TimeoutSec 2
            if ($health.status -eq 'UP') { return $true }
        }
        catch { Start-Sleep -Milliseconds 500 }
    }
    return $false
}

function New-LocalSecret {
    $bytes = [byte[]]::new(32)
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    return ([BitConverter]::ToString($bytes)).Replace('-', '')
}

$dbPassword = New-LocalSecret
$env:SERVICEFLOW_DB_PASSWORD = $dbPassword
$env:SERVICEFLOW_JWT_SECRET = New-LocalSecret
$env:SERVICEFLOW_INTERNAL_TOKEN = New-LocalSecret

$mysqld = $null
$backend = $null
$mcp = $null
$success = $false

try {
    # 1. Local MySQL data directory.
    if (-not (Test-Path -LiteralPath (Join-Path $dbData 'mysql'))) {
        New-Item -ItemType Directory -Path $dbData -Force | Out-Null
        $initArgs = "--no-defaults --initialize-insecure --basedir=`"$mysqlBase`" --datadir=`"$dbData`" --console"
        $init = Start-Process -FilePath $mysqldExe -ArgumentList $initArgs -Wait -PassThru -WindowStyle Hidden `
            -RedirectStandardOutput (Join-Path $logDir 'm3-mysql-init.out.log') `
            -RedirectStandardError (Join-Path $logDir 'm3-mysql-init.err.log')
        if ($init.ExitCode -ne 0) { throw "MySQL initialize failed with exit code $($init.ExitCode)" }
        Write-Host "[1/5] Local MySQL data directory initialized"
    }
    else {
        Write-Host "[1/5] Local MySQL data directory already exists"
    }

    # 2. Start isolated MySQL on a non-default port (never touch Windows MySQL80 on 3306).
    $mysqlErr = Join-Path $logDir 'm3-mysqld.err.log'
    $mysqlArgs = "--no-defaults --basedir=`"$mysqlBase`" --datadir=`"$dbData`" --port=$DbPort --bind-address=127.0.0.1 --mysqlx-port=33070 --log-error=`"$mysqlErr`" --pid-file=`"$(Join-Path $dbRoot 'mysqld.pid')`""
    $mysqld = Start-Process -FilePath $mysqldExe -ArgumentList $mysqlArgs -PassThru -WindowStyle Hidden
    if (-not (Wait-Port -Port $DbPort -TimeoutSeconds 45)) { throw "Local MySQL did not start on port $DbPort" }
    if ($mysqld.HasExited) { throw "Local MySQL exited early (code $($mysqld.ExitCode)). See $mysqlErr" }
    Write-Host "[2/5] Isolated MySQL is listening on 127.0.0.1:$DbPort"

    # 3. Reset the synthetic database.
    $resetSql = "DROP DATABASE IF EXISTS serviceflow; CREATE DATABASE serviceflow CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci; CREATE USER IF NOT EXISTS 'serviceflow'@'%' IDENTIFIED BY '$dbPassword'; ALTER USER 'serviceflow'@'%' IDENTIFIED BY '$dbPassword'; GRANT ALL PRIVILEGES ON serviceflow.* TO 'serviceflow'@'%'; FLUSH PRIVILEGES;"
    & $mysqlExe -h 127.0.0.1 -P $DbPort -u root -e $resetSql
    if ($LASTEXITCODE -ne 0) { throw "Failed to reset the local serviceflow database" }

    # Redis lives outside the dropped database. Clear ServiceFlow cache/rate keys so a
    # freshly seeded DB never reuses stale slots (for example after a previous reschedule).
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

    # 4. Start backend with DeepSeek key inherited from the environment.
    $env:SERVICEFLOW_DB_URL = "jdbc:mysql://127.0.0.1:$DbPort/serviceflow?useUnicode=true&characterEncoding=utf8&useSSL=false&allowPublicKeyRetrieval=true&serverTimezone=Asia/Shanghai"
    $backendArgs = @()
    $backendArgs += $javaTlsArgs
    $backendArgs += @('-jar', $jar, "--server.port=$BackendPort")
    $backend = Start-Process -FilePath 'java' -ArgumentList $backendArgs `
        -WorkingDirectory (Join-Path $projectRoot 'backend') -PassThru -WindowStyle Hidden `
        -RedirectStandardOutput (Join-Path $logDir 'm3-backend.out.log') `
        -RedirectStandardError (Join-Path $logDir 'm3-backend.err.log')
    $healthy = Wait-Health -Url "http://127.0.0.1:$BackendPort/actuator/health" -TimeoutSeconds 60
    if (-not $healthy) {
        Get-Content (Join-Path $logDir 'm3-backend.out.log') -ErrorAction SilentlyContinue | Select-Object -Last 30
        Get-Content (Join-Path $logDir 'm3-backend.err.log') -ErrorAction SilentlyContinue | Select-Object -Last 20
        throw "Backend did not become healthy"
    }
    Write-Host "[3/5] Spring Boot backend is UP on port $BackendPort (DeepSeek key configured in child env)"

    # 5. Start MCP tool server and run the real-model conversation flow.
    $env:SERVICEFLOW_API_BASE_URL = "http://127.0.0.1:$BackendPort"
    $env:SERVICEFLOW_API_TIMEOUT_SECONDS = '10'
    $env:SERVICEFLOW_MCP_PORT = "$McpPort"
    $env:SERVICEFLOW_MCP_HOST = '127.0.0.1'
    $mcp = Start-Process -FilePath $python -ArgumentList 'server.py' -WorkingDirectory $serverDir -PassThru -WindowStyle Hidden `
        -RedirectStandardOutput (Join-Path $logDir 'm3-mcp.out.log') `
        -RedirectStandardError (Join-Path $logDir 'm3-mcp.err.log')
    if (-not (Wait-Port -Port $McpPort -TimeoutSeconds 30)) { throw "MCP tool server did not start on port $McpPort" }
    Write-Host "[4/5] FastMCP tool server is listening on port $McpPort"

    $env:PYTHONIOENCODING = 'utf-8'
    & $python $e2eScript --api-base "http://127.0.0.1:$BackendPort"
    if ($LASTEXITCODE -ne 0) { throw "M3 $Suite Python script failed with exit code $LASTEXITCODE" }
    $success = $true
    Write-Host "[5/5] M3 end-to-end flow finished"
}
finally {
    if ($mcp -and -not $mcp.HasExited) {
        try { Stop-Process -Id $mcp.Id -Force -ErrorAction SilentlyContinue } catch { }
    }
    if ($backend -and -not $backend.HasExited) {
        try { Stop-Process -Id $backend.Id -Force -ErrorAction SilentlyContinue } catch { }
    }
    if ($mysqld -and -not $mysqld.HasExited) {
        try {
            & $mysqladminExe -h 127.0.0.1 -P $DbPort -u root shutdown 2>$null | Out-Null
        }
        catch { }
        Start-Sleep -Milliseconds 800
        if (-not $mysqld.HasExited) {
            try { Stop-Process -Id $mysqld.Id -Force -ErrorAction SilentlyContinue } catch { }
        }
    }
    Start-Sleep -Milliseconds 500
    foreach ($port in @($BackendPort, $McpPort, $DbPort)) {
        $listeners = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
        if ($listeners) {
            foreach ($processId in ($listeners.OwningProcess | Select-Object -Unique)) {
                try { Stop-Process -Id $processId -Force -ErrorAction SilentlyContinue } catch { }
            }
        }
    }
}

if (-not $success) { exit 1 }
