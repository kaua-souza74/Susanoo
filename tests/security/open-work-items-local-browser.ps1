[CmdletBinding()]
param()

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'
$workspaceRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$labRoot = Join-Path $workspaceRoot 'docs\security\diagnostics\work-items-http-lab-local-20261104-a1'
$executionRoot = Join-Path $labRoot 'next-executions'
if (-not (Test-Path -LiteralPath $executionRoot -PathType Container)) { throw 'No local Next.js execution snapshot exists.' }
$latest = Get-ChildItem -LiteralPath $executionRoot -Directory | Where-Object { $_.Name -like 'next-*' } | Sort-Object LastWriteTimeUtc -Descending | Select-Object -First 1
if (-not $latest) { throw 'No local Next.js execution snapshot exists.' }
$health = Invoke-WebRequest -Uri 'http://127.0.0.1:3002/__health' -UseBasicParsing -TimeoutSec 3
if ($health.StatusCode -ne 200 -or $health.Content -notmatch 'local-proxy-ready') { throw 'The loopback browser proxy is not running.' }
$app = Invoke-WebRequest -Uri 'http://127.0.0.1:3001/' -UseBasicParsing -TimeoutSec 5
if ($app.StatusCode -ne 200) { throw 'The local Next.js app is not responding on loopback.' }
$edgeCandidates = @(
  (Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe'),
  (Join-Path $env:ProgramFiles 'Microsoft\Edge\Application\msedge.exe'),
  (Join-Path $env:LOCALAPPDATA 'Microsoft\Edge\Application\msedge.exe')
) | Where-Object { $_ -and (Test-Path -LiteralPath $_ -PathType Leaf) }
if (-not $edgeCandidates) { throw 'Microsoft Edge was not found; the isolated browser launch cannot be guaranteed.' }
$profile = Join-Path $latest.FullName 'browser-profile'
New-Item -ItemType Directory -Path $profile -Force | Out-Null
$arguments = @(
  "--user-data-dir=`"$profile`"",
  '--no-first-run',
  '--disable-sync',
  '--disable-background-networking',
  '--disable-component-update',
  '--disable-default-apps',
  '--disable-domain-reliability',
  '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
  '--proxy-server=http://127.0.0.1:3002',
  '--proxy-bypass-list=<-loopback>',
  '--host-resolver-rules=MAP * ~NOTFOUND,EXCLUDE localhost',
  'http://localhost:3001/'
)
Start-Process -FilePath @($edgeCandidates)[0] -ArgumentList $arguments | Out-Null
Write-Output 'Opened isolated Edge profile. HTTP access is restricted to the loopback app and Supabase gateway by the local proxy.'
