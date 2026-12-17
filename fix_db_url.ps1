$env:PATH = "C:\Program Files\nodejs;C:\Users\harit\AppData\Roaming\npm;$env:PATH"
Set-Location "C:\Users\harit\OneDrive\Altum\private-crm"

# Lê DATABASE_URL do .env local
$envContent = Get-Content .env -Raw
if ($envContent -notmatch 'DATABASE_URL=([^\r\n]+)') {
    Write-Host "DATABASE_URL nao encontrada no .env local"
    exit 1
}
$rawUrl = $matches[1].Trim().Trim('"').Trim("'")

# Adiciona flags pgbouncer + connection_limit se ainda nao existirem
$separator = if ($rawUrl -match '\?') { '&' } else { '?' }
$flags = @()
if ($rawUrl -notmatch 'pgbouncer=') { $flags += 'pgbouncer=true' }
if ($rawUrl -notmatch 'connection_limit=') { $flags += 'connection_limit=1' }
if ($rawUrl -notmatch 'connect_timeout=') { $flags += 'connect_timeout=15' }

if ($flags.Count -eq 0) {
    Write-Host "URL ja tem todas as flags necessarias"
    exit 0
}

$newUrl = $rawUrl + $separator + ($flags -join '&')
Write-Host "Adicionando flags: $($flags -join ', ')"
Write-Host "(URL mantida segura - nao printada)"

# Remove env antiga
Write-Host "`nRemovendo DATABASE_URL antiga..."
"y" | vercel env rm DATABASE_URL production --yes 2>&1 | Select-String "Removed|error" | Select-Object -First 1

# Adiciona nova com flags
Write-Host "Adicionando DATABASE_URL com flags..."
$newUrl | vercel env add DATABASE_URL production 2>&1 | Select-String "Added|error" | Select-Object -First 1

Write-Host "`nPronto. Faca um redeploy: vercel --prod --yes"
