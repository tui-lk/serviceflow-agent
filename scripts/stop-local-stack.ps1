$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$logs = Join-Path $projectRoot 'logs'
New-Item -ItemType Directory -Path $logs -Force | Out-Null
$stopFile = Join-Path $logs 'dev-stack.stop'
Set-Content -LiteralPath $stopFile -Value 'stop' -Encoding ascii
Write-Output "Stop signal sent. The start-local-stack.ps1 process should stop MySQL, backend and MCP within a few seconds."
