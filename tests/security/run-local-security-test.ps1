param(
  [Parameter(Mandatory = $true)][string]$TestModule,
  [string]$TestUrl = 'http://127.0.0.1:54321'
)
$ErrorActionPreference = 'Stop'
if ($TestUrl -notmatch '^https?://(?:127\.0\.0\.1|localhost)(?::\d+)?(?:/|$)') { throw 'The requested test endpoint is not loopback; no test was started.' }
$secretsPath = Join-Path $PSScriptRoot '..\..\.security-staging\supabase\.temp\start-secrets\supabase_edge_runtime_susanoo-security-staging\env\docker.env'
if (-not (Test-Path -LiteralPath $secretsPath)) { throw 'Local Supabase secret file is absent; start the local staging stack first.' }

$secrets = @{}
foreach ($line in Get-Content -LiteralPath $secretsPath) {
  if ($line -match '^([^#=]+)=(.*)$') { $secrets[$matches[1]] = $matches[2].Trim('"') }
}
foreach ($entry in @{
  LOCAL_SUPABASE_URL = $TestUrl
  LOCAL_SUPABASE_ANON_KEY = $secrets['SUPABASE_ANON_KEY']
  LOCAL_SUPABASE_SERVICE_KEY = $secrets['SUPABASE_SERVICE_ROLE_KEY']
}.GetEnumerator()) {
  if (-not $entry.Value) { throw 'Local Supabase credentials are incomplete.' }
  Set-Item -Path "Env:$($entry.Key)" -Value $entry.Value
}

# Erase conventional project variables before loading tests. The guard runner also
# checks any URL-like values left in the process before dynamically importing tests.
Get-ChildItem Env: | Where-Object { $_.Name -match 'SUPABASE|DATABASE|POSTGRES|DIRECT_URL' -and $_.Name -notmatch '^LOCAL_SUPABASE_' } | ForEach-Object { Remove-Item -LiteralPath "Env:$($_.Name)" }
Push-Location (Resolve-Path (Join-Path $PSScriptRoot '..\..'))
try { node (Join-Path $PSScriptRoot 'run-local-security-test.mjs') $TestModule }
finally { Pop-Location }
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
