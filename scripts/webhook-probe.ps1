# Temporary integration probe: boots the API on a spare port with a known
# webhook secret, then exercises the raw-body HMAC path end to end.
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -File scripts\webhook-probe.ps1
$ErrorActionPreference = "Stop"
$secret = "whsec_local_probe_secret"
$port = 5099
$base = "http://localhost:$port/api/v1"

$env:STRIPE_WEBHOOK_SECRET = $secret
$env:STRIPE_SECRET_KEY = "sk_test_probe"
$env:PORT = "$port"
$env:MONGODB_URI = (Get-Content .env | Where-Object { $_ -match "^MONGODB_URI=" }) -replace "^MONGODB_URI=", ""

$job = Start-Job -ScriptBlock {
  param($wd)
  Set-Location $wd
  npx tsx src/server.ts
} -ArgumentList (Get-Location).Path

$ready = $false
for ($i = 0; $i -lt 60; $i++) {
  Start-Sleep -Milliseconds 1000
  $code = (curl.exe -s -o NUL -w "%{http_code}" "$base/payments/history" 2>$null)
  if ($code -eq "401") { $ready = $true; break }
}
if (-not $ready) {
  Write-Output "SERVER DID NOT START"
  Receive-Job $job | Select-Object -Last 30
  Stop-Job $job; Remove-Job $job -Force
  exit 1
}
Write-Output "server up (history -> 401 as expected)"

$payload = '{"id":"evt_probe_1","type":"checkout.session.completed","data":{"object":{"id":"cs_probe_unknown"}}}'
$payloadFile = Join-Path $env:TEMP "wh_payload.json"
Set-Content -LiteralPath $payloadFile -Value $payload -Encoding ascii -NoNewline

$ts = [int]([DateTimeOffset]::UtcNow.ToUnixTimeSeconds())

# Sign a file's contents exactly like Stripe: HMAC-SHA256 over "<ts>.<body>".
function Sign-File($path, $timestamp, $key) {
  return (& node -e "const c=require('node:crypto'),f=require('node:fs');const [p,ts,k]=process.argv.slice(1);console.log('t='+ts+',v1='+c.createHmac('sha256',k).update(ts+'.'+f.readFileSync(p,'utf8')).digest('hex'))" $path "$timestamp" $key)
}

function Post-Webhook($sig) {
  $req = @("-s", "-o", "-", "-w", "`n%{http_code}", "-X", "POST", "$base/payments/webhook",
           "-H", "Content-Type: application/json")
  if ($sig) { $req += @("-H", "Stripe-Signature: $sig") }
  $req += @("--data-binary", "@$payloadFile")
  return (curl.exe @req) -join " "
}

$sig = Sign-File $payloadFile $ts $secret
Write-Output "valid-sig: $(Post-Webhook $sig)"

$badSig = "t=$ts,v1=0000000000000000000000000000000000000000000000000000000000000000"
Write-Output "wrong-sig: $(Post-Webhook $badSig)"

# Signature of a DIFFERENT body — proves the raw bytes are what gets signed.
$otherFile = Join-Path $env:TEMP "wh_other.json"
Set-Content -LiteralPath $otherFile -Value '{"id":"evt_probe_1","type":"checkout.session.completed","data":{"object":{"id":"cs_probe_other"}}}' -Encoding ascii -NoNewline
$mismatchSig = Sign-File $otherFile $ts $secret
Write-Output "tampered-body: $(Post-Webhook $mismatchSig)"

Write-Output "no-sig: $(Post-Webhook $null)"

# Auth is still enforced on the payment routes of this same server.
$coFile = Join-Path $env:TEMP "co.json"
Set-Content -LiteralPath $coFile -Value '{"bookingId":"65f1c0de1a2b3c4d5e6f7a8b"}' -Encoding ascii -NoNewline
$coOut = curl.exe -s -o - -w "`n%{http_code}" -X POST "$base/payments/create-checkout-session" `
  -H "Content-Type: application/json" --data-binary "@$coFile"
Write-Output "checkout-noauth: $($coOut -join ' ')"

Stop-Job $job
Receive-Job $job | Select-Object -Last 25
Remove-Job $job -Force
