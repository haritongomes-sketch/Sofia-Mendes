$env:PATH = "C:\Program Files\nodejs;C:\Users\harit\AppData\Roaming\npm;$env:PATH"
Set-Location "C:\Users\harit\OneDrive\Altum\private-crm"

$skip = @('TZ', 'NODE_ENV', 'PORT')

Get-Content .env | ForEach-Object {
    $line = $_.Trim()
    if ($line -match '^([A-Z_]+)=(.+)$') {
        $key = $matches[1]
        $val = $matches[2].Trim('"').Trim("'")
        if ($skip -contains $key) {
            Write-Host "SKIP $key (reservado)"
            return
        }
        Write-Host "ADD  $key..."
        $val | vercel env add $key production 2>&1 | Select-String -Pattern "Added|error|already" | Select-Object -First 1
    }
}

Write-Host "`n--- Listing production envs ---"
vercel env ls production 2>&1 | Select-Object -Last 20
