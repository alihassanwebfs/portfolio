# Creates the local "portfolio" database and its own login, writes backend\.env
# and applies migrations. It never drops or overwrites an existing database.
# The postgres password is typed here, used in memory and not saved anywhere.
param(
    [int]$Port = 5432,
    [string]$PgBin = 'C:\Program Files\PostgreSQL\19\bin'
)

$ErrorActionPreference = 'Stop'
$backend = Join-Path $PSScriptRoot '..\backend'
$psql = Join-Path $PgBin 'psql.exe'

function Invoke-Sql([string]$Sql) {
    # SQL goes through stdin so the new password never appears on a command line.
    $result = $Sql | & $psql -X -w -h localhost -p $Port -U postgres -d postgres -tA -v ON_ERROR_STOP=1
    if ($LASTEXITCODE -ne 0) { throw 'psql failed. Check the password and port.' }
    return $result
}

$secure = Read-Host "Password of the 'postgres' user on port $Port" -AsSecureString
$env:PGPASSWORD = [System.Net.NetworkCredential]::new('', $secure).Password

try {
    "Server version: $(Invoke-Sql 'SHOW server_version;')"

    $bytes = New-Object byte[] 24
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    $appPassword = -join ($bytes | ForEach-Object { $_.ToString('x2') })

    $roleExists = Invoke-Sql "SELECT 1 FROM pg_roles WHERE rolname = 'portfolio_app';"
    $verb = if ($roleExists) { 'ALTER' } else { 'CREATE' }
    Invoke-Sql "$verb ROLE portfolio_app LOGIN PASSWORD '$appPassword';" | Out-Null

    if (Invoke-Sql "SELECT 1 FROM pg_database WHERE datname = 'portfolio';") {
        'Database "portfolio" already exists; keeping it.'
    } else {
        Invoke-Sql 'CREATE DATABASE portfolio OWNER portfolio_app;' | Out-Null
        'Database "portfolio" created.'
    }

    @(
        "DATABASE_URL=postgresql://portfolio_app:$appPassword@localhost:$Port/portfolio"
        'ALLOWED_ORIGINS=http://localhost:5173'
        'PORT=4000'
    ) | Set-Content -Path (Join-Path $backend '.env') -Encoding ascii
    'Wrote backend\.env'
}
finally {
    Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
}

Push-Location $backend
try {
    node scripts/migrate.js
    if ($LASTEXITCODE -ne 0) { throw 'Migration failed.' }
    'Local database is ready.'
}
finally { Pop-Location }
