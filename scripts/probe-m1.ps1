param(
    [string]$Message = "hello from Java - M1 probe",
    [int]$BackendPort = 18080,
    [int]$McpPort = 8765,
    [int]$DbPort = 3307
)

# M1 end-to-end probe:
#   FastMCP server (Python) <- Streamable HTTP/MCP -> Spring Boot backend (Java)
# Requires an already-built backend jar and an installed project venv.

$ErrorActionPreference = 'Stop'

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$python = Join-Path $projectRoot '.venv\Scripts\python.exe'
$serverDir = Join-Path $projectRoot 'mcp-servers\data-tools'
$serverScript = Join-Path $serverDir 'server.py'
$jar = Join-Path $projectRoot 'backend\target\serviceflow-backend-0.0.1-SNAPSHOT.jar'
$logDir = Join-Path $projectRoot 'logs'
$responseFile = Join-Path $logDir 'm1-probe-response.json'
$dbRoot = Join-Path $projectRoot '.localmysql'
$dbData = Join-Path $dbRoot 'data'
$mysqlBase = 'C:\Program Files\MySQL\MySQL Server 8.0'
if ($env:MYSQL_HOME) { $mysqlBase = $env:MYSQL_HOME }
$mysqldExe = Join-Path $mysqlBase 'bin\mysqld.exe'
$mysqlExe = Join-Path $mysqlBase 'bin\mysql.exe'
$mysqladminExe = Join-Path $mysqlBase 'bin\mysqladmin.exe'

if (-not (Test-Path -LiteralPath $python)) {
    throw "Python venv not found: $python. Create ai-project\.venv and install mcp-servers\data-tools\requirements.txt first."
}
if (-not (Test-Path -LiteralPath $jar)) {
    throw "Backend jar not found: $jar. Build it first with: cd backend; .\mvnw.cmd -DskipTests package"
}
if (-not (Test-Path -LiteralPath $mysqldExe)) {
    throw "MySQL server binary not found: $mysqldExe. Set MYSQL_HOME or edit this script."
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
        catch {
            Start-Sleep -Milliseconds 400
        }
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

$mcpProcess = $null
$backendProcess = $null
$mysqldProcess = $null
$oldMcpPort = $env:SERVICEFLOW_MCP_PORT
$success = $false

try {
    # The backend now owns the ticket database, so the probe needs the isolated local MySQL too.
    if (-not (Test-Path -LiteralPath (Join-Path $dbData 'mysql'))) {
        New-Item -ItemType Directory -Path $dbData -Force | Out-Null
        $initArgs = "--no-defaults --initialize-insecure --basedir=`"$mysqlBase`" --datadir=`"$dbData`" --console"
        $init = Start-Process -FilePath $mysqldExe -ArgumentList $initArgs -Wait -PassThru -WindowStyle Hidden `
            -RedirectStandardOutput (Join-Path $logDir 'm1-mysql-init.out.log') `
            -RedirectStandardError (Join-Path $logDir 'm1-mysql-init.err.log')
        if ($init.ExitCode -ne 0) { throw "MySQL initialize failed with exit code $($init.ExitCode)" }
    }
    $mysqlArgs = "--no-defaults --basedir=`"$mysqlBase`" --datadir=`"$dbData`" --port=$DbPort --bind-address=127.0.0.1 --mysqlx-port=33070 --log-error=`"$(Join-Path $dbRoot 'logs\mysqld.err.log')`" --pid-file=`"$(Join-Path $dbRoot 'mysqld.pid')`""
    $mysqldProcess = Start-Process -FilePath $mysqldExe -ArgumentList $mysqlArgs -PassThru -WindowStyle Hidden
    if (-not (Wait-Port -Port $DbPort -TimeoutSeconds 45)) { throw "Local MySQL did not start on port $DbPort" }
    $ensureSql = "CREATE DATABASE IF NOT EXISTS serviceflow CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci; CREATE USER IF NOT EXISTS 'serviceflow'@'%' IDENTIFIED BY '$dbPassword'; ALTER USER 'serviceflow'@'%' IDENTIFIED BY '$dbPassword'; GRANT ALL PRIVILEGES ON serviceflow.* TO 'serviceflow'@'%'; FLUSH PRIVILEGES;"
    & $mysqlExe -h 127.0.0.1 -P $DbPort -u root -e $ensureSql
    if ($LASTEXITCODE -ne 0) { throw "Failed to ensure the local serviceflow database" }
    $env:SERVICEFLOW_DB_URL = "jdbc:mysql://127.0.0.1:$DbPort/serviceflow?useUnicode=true&characterEncoding=utf8&useSSL=false&allowPublicKeyRetrieval=true&serverTimezone=Asia/Shanghai"

    $env:SERVICEFLOW_MCP_PORT = "$McpPort"
    $mcpProcess = Start-Process -FilePath $python -ArgumentList 'server.py' `
        -WorkingDirectory $serverDir -PassThru -WindowStyle Hidden `
        -RedirectStandardOutput (Join-Path $logDir 'mcp-server.out.log') `
        -RedirectStandardError (Join-Path $logDir 'mcp-server.err.log')
    if (-not (Wait-Port -Port $McpPort -TimeoutSeconds 30)) {
        throw "FastMCP server did not start listening on port $McpPort"
    }
    Write-Host "[1/3] FastMCP server is listening on port $McpPort"

    $mcpUrl = "http://127.0.0.1:$McpPort/mcp"
    $backendArgs = @(
        '-jar', $jar,
        "--server.port=$BackendPort",
        "--serviceflow.mcp.url=$mcpUrl"
    )
    $backendProcess = Start-Process -FilePath 'java' -ArgumentList $backendArgs `
        -WorkingDirectory (Join-Path $projectRoot 'backend') -PassThru -WindowStyle Hidden `
        -RedirectStandardOutput (Join-Path $logDir 'backend.out.log') `
        -RedirectStandardError (Join-Path $logDir 'backend.err.log')

    $healthy = $false
    $stopwatch = [System.Diagnostics.Stopwatch]::StartNew()
    while ($stopwatch.Elapsed.TotalSeconds -lt 60) {
        if ($backendProcess.HasExited) {
            throw "Backend exited early with exit code $($backendProcess.ExitCode)"
        }
        try {
            $health = Invoke-RestMethod -Uri "http://127.0.0.1:$BackendPort/actuator/health" -TimeoutSec 2
            if ($health.status -eq 'UP') {
                $healthy = $true
                break
            }
        }
        catch {
            Start-Sleep -Milliseconds 600
        }
    }
    if (-not $healthy) {
        throw "Backend did not become healthy on port $BackendPort within 60 seconds"
    }
    Write-Host "[2/3] Spring Boot backend is UP on port $BackendPort"

    $encodedMessage = [uri]::EscapeDataString($Message)
    $probeUrl = "http://127.0.0.1:$BackendPort/api/probe/mcp?message=$encodedMessage"
    & $python -c "import sys, urllib.request; open(sys.argv[2], 'wb').write(urllib.request.urlopen(sys.argv[1], timeout=30).read())" $probeUrl $responseFile
    if ($LASTEXITCODE -ne 0) {
        throw "HTTP probe request failed (python exit code $LASTEXITCODE)"
    }

    $raw = Get-Content -LiteralPath $responseFile -Raw -Encoding UTF8
    $response = $raw | ConvertFrom-Json
    $raw
    if (-not $response.ok) { throw "Probe returned ok=false" }
    if ($response.toolIsError) { throw "MCP tool returned an error result" }
    if ($response.tools.name -notcontains 'ping') { throw "Tool 'ping' was not discovered" }
    if ($response.resultText -notmatch 'pong') { throw "Unexpected tool result text: $($response.resultText)" }

    Write-Host "[3/3] Java discovered tool 'ping' and received: $($response.resultText)"
    Write-Host "      modernProtocol=$($response.modernProtocol); server=$($response.serverUrl)"
    $success = $true
}
finally {
    foreach ($process in @($backendProcess, $mcpProcess)) {
        if ($process -and -not $process.HasExited) {
            try { Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue } catch { }
        }
    }
    if ($mysqldProcess -and -not $mysqldProcess.HasExited) {
        try { & $mysqladminExe -h 127.0.0.1 -P $DbPort -u root shutdown 2>$null | Out-Null } catch { }
        Start-Sleep -Milliseconds 800
        if (-not $mysqldProcess.HasExited) {
            try { Stop-Process -Id $mysqldProcess.Id -Force -ErrorAction SilentlyContinue } catch { }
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
    if ($null -eq $oldMcpPort) {
        Remove-Item Env:SERVICEFLOW_MCP_PORT -ErrorAction SilentlyContinue
    }
    else {
        $env:SERVICEFLOW_MCP_PORT = $oldMcpPort
    }
}

if (-not $success) {
    exit 1
}
