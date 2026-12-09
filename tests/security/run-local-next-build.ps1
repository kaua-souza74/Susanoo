$ErrorActionPreference = 'Stop'
$repo = Resolve-Path (Join-Path $PSScriptRoot '..\..')
$originalEnv = Join-Path $repo '.env.local'
$heldEnv = Join-Path $repo '.env.local.p0c9l7-held'
$envWasHeld = $false
$secretsPath = Join-Path $repo '.security-staging\supabase\.temp\start-secrets\supabase_edge_runtime_susanoo-security-staging\env\docker.env'
if (-not (Test-Path -LiteralPath $secretsPath)) { throw 'Local Supabase Docker secrets are unavailable.' }
$secrets = @{}
foreach ($line in Get-Content -LiteralPath $secretsPath) {
  if ($line -match '^([^#=]+)=(.*)$') { $secrets[$matches[1]] = $matches[2].Trim('"') }
}
$env:LOCAL_SUPABASE_URL = 'http://127.0.0.1:54321'
$env:LOCAL_SUPABASE_ANON_KEY = $secrets['SUPABASE_ANON_KEY']
$env:LOCAL_SUPABASE_SERVICE_KEY = $secrets['SUPABASE_SERVICE_ROLE_KEY']
$env:NEXT_PUBLIC_SUPABASE_URL = $env:LOCAL_SUPABASE_URL
$env:NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = $env:LOCAL_SUPABASE_ANON_KEY
$env:SUPABASE_SECRET_KEY = $env:LOCAL_SUPABASE_SERVICE_KEY
$env:SUPABASE_SERVICE_ROLE_KEY = $env:LOCAL_SUPABASE_SERVICE_KEY
$env:NEXT_TELEMETRY_DISABLED = '1'
$env:NODE_OPTIONS = '--import=./tests/security/local-network-guard-preload.mjs'
Get-ChildItem Env: | Where-Object { $_.Name -match 'VERCEL|MERCADOPAGO|MP_ACCESS|DATABASE|POSTGRES|DIRECT_URL' } | ForEach-Object { Remove-Item -LiteralPath "Env:$($_.Name)" }
if (-not $env:LOCAL_SUPABASE_ANON_KEY -or -not $env:LOCAL_SUPABASE_SERVICE_KEY) { throw 'Local Supabase Docker keys are incomplete.' }
Push-Location $repo
try {
  if (Test-Path -LiteralPath $originalEnv) {
    if (Test-Path -LiteralPath $heldEnv) { throw 'An existing temporary env hold file must be resolved first.' }
    Move-Item -LiteralPath $originalEnv -Destination $heldEnv
    $envWasHeld = $true
  }
  Write-Host 'NEXT TYPEGEN'
  & node '.\node_modules\next\dist\bin\next' typegen
  if ($LASTEXITCODE -ne 0) { throw "next typegen failed ($LASTEXITCODE)" }
  Write-Host 'TSC'
  & node '.\node_modules\typescript\bin\tsc' --noEmit
  if ($LASTEXITCODE -ne 0) { throw "tsc failed ($LASTEXITCODE)" }
  Write-Host 'BUILD'
  & npm run build
  if ($LASTEXITCODE -ne 0) { throw "npm run build failed ($LASTEXITCODE)" }
}
finally {
  if ($envWasHeld -and (Test-Path -LiteralPath $heldEnv)) { Move-Item -LiteralPath $heldEnv -Destination $originalEnv }
  Pop-Location
}
