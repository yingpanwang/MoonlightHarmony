# Sunshine pairing phase 1-3 probe (PC / .NET)
# After launch, enter PIN 8888 in Sunshine Web UI
$ErrorActionPreference = 'Stop'
$pin = '8888'
$base = 'http://127.0.0.1:47989'
$uniqueid = 'PCDEBUG01234567'
$uuid = [Guid]::NewGuid().ToString('N')

function ToHex([byte[]]$b) { [BitConverter]::ToString($b).Replace('-','') }
function FromHex([string]$s) {
  $r = New-Object byte[] ($s.Length/2)
  for($i=0; $i -lt $r.Length; $i++){ $r[$i]=[Convert]::ToByte($s.Substring($i*2,2),16) }
  return $r
}
function Sha256([byte[]]$b) { return [System.Security.Cryptography.SHA256]::Create().ComputeHash($b) }
function RandBytes([int]$n) {
  $b = New-Object byte[] $n
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
  return $b
}
function AesEcb([byte[]]$key, [byte[]]$data, [bool]$encrypt) {
  $aes = [System.Security.Cryptography.Aes]::Create()
  $aes.Mode = [System.Security.Cryptography.CipherMode]::ECB
  $aes.Padding = [System.Security.Cryptography.PaddingMode]::None
  $aes.Key = $key
  try {
    if ($encrypt) { return $aes.CreateEncryptor().TransformFinalBlock($data, 0, $data.Length) }
    else { return $aes.CreateDecryptor().TransformFinalBlock($data, 0, $data.Length) }
  } finally { $aes.Dispose() }
}

# 0) reuse or create client cert
$clientCert = Get-ChildItem Cert:\CurrentUser\My | Where-Object { $_.Subject -eq 'CN=pc-debug-client' } | Select-Object -First 1
if ($null -eq $clientCert) {
  $clientCert = New-SelfSignedCertificate -Subject 'CN=pc-debug-client' -KeyAlgorithm RSA -KeyLength 2048 -CertStoreLocation 'Cert:\CurrentUser\My' -NotAfter (Get-Date).AddDays(7)
}
Write-Host ("[0] client cert: " + $clientCert.Subject + " raw=" + $clientCert.RawData.Length + "B")
$certPem = "-----BEGIN CERTIFICATE-----`r`n" + [Convert]::ToBase64String($clientCert.RawData, [Base64FormattingOptions]::InsertLineBreaks) + "`r`n-----END CERTIFICATE-----"

$common = "uniqueid=$uniqueid&uuid=$uuid&devicename=PC-Debug&updateState=1"

# 1) getservercert (blocks until Web UI PIN)
$salt = RandBytes 16
$pinBytes = [System.Text.Encoding]::ASCII.GetBytes($pin)
$mat = New-Object byte[] (16 + $pinBytes.Length)
[Array]::Copy($salt, $mat, 16)
[Array]::Copy($pinBytes, 0, $mat, 16, $pinBytes.Length)
$key16 = New-Object byte[] 16
[Array]::Copy((Sha256 $mat), $key16, 16)

function GetBody($resp) {
  $raw = $resp.Content
  if ($raw -is [byte[]]) { return [Text.Encoding]::UTF8.GetString($raw) }
  return [string]$raw
}

Write-Host "[1] getservercert sent. Enter PIN 8888 in Sunshine Web UI now..."
$q1 = "$base/pair?$common&phrase=getservercert&salt=$(ToHex $salt)&clientcert=$(ToHex ([Text.Encoding]::UTF8.GetBytes($certPem)))"
$r1 = GetBody (Invoke-WebRequest -Uri $q1 -TimeoutSec 200 -UseBasicParsing)
if ($r1 -notmatch '<plaincert>([0-9a-fA-F]+)</plaincert>') { throw "phase1 failed: $r1" }
$serverPem = [Text.Encoding]::UTF8.GetString((FromHex $Matches[1]))
$body = ($serverPem -replace '-----BEGIN CERTIFICATE-----','' -replace '-----END CERTIFICATE-----','') -replace '\s',''
$serverCert = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2 (,[Convert]::FromBase64String($body))
Write-Host ("[1] server cert: " + $serverCert.Subject + " | " + $serverCert.PublicKey.Oid.FriendlyName + " " + $serverCert.PublicKey.Key.KeySize)

# 2) clientchallenge
$randomChallenge = RandBytes 16
$q2 = "$base/pair?$common&clientchallenge=$(ToHex (AesEcb $key16 $randomChallenge $true))"
$r2 = GetBody (Invoke-WebRequest -Uri $q2 -TimeoutSec 30 -UseBasicParsing)
if ($r2 -notmatch '<challengeresponse>([0-9a-fA-F]+)</challengeresponse>') { throw "phase2 failed: $r2" }
$respBytes = AesEcb $key16 (FromHex $Matches[1]) $false
Write-Host ("[2] challengeresponse decrypted length: " + $respBytes.Length)
$serverResponse = New-Object byte[] 32
[Array]::Copy($respBytes, $serverResponse, 32)
$serverChallenge = New-Object byte[] 16
[Array]::Copy($respBytes, 32, $serverChallenge, 0, 16)

# 3) serverchallengeresp (Sunshine stores clienthash without validation, doc 3.4)
$material = New-Object byte[] 32
$q3 = "$base/pair?$common&serverchallengeresp=$(ToHex (AesEcb $key16 $material $true))"
$r3 = GetBody (Invoke-WebRequest -Uri $q3 -TimeoutSec 30 -UseBasicParsing)
if ($r3 -notmatch '<pairingsecret>([0-9a-fA-F]+)</pairingsecret>') { throw "phase3 failed: $r3" }
$secretBytes = FromHex $Matches[1]
Write-Host ("[3] pairingsecret total length: " + $secretBytes.Length + " (= 16 secret + " + ($secretBytes.Length - 16) + " sig)")
$serverSecret = New-Object byte[] 16
[Array]::Copy($secretBytes, $serverSecret, 16)
$sig = New-Object byte[] ($secretBytes.Length - 16)
[Array]::Copy($secretBytes, 16, $sig, 0, $sig.Length)

# 4) verify with multiple combos
$rsa = [System.Security.Cryptography.X509Certificates.RSACertificateExtensions]::GetRSAPublicKey($serverCert)
$sha = [System.Security.Cryptography.HashAlgorithmName]::SHA256
$sha1 = [System.Security.Cryptography.HashAlgorithmName]::SHA1
$pkcs1 = [System.Security.Cryptography.RSASignaturePadding]::Pkcs1
$pss = [System.Security.Cryptography.RSASignaturePadding]::Pss

Write-Host ("PKCS1/SHA256  verify(secret16):         " + $rsa.VerifyData($serverSecret, $sig, $sha, $pkcs1))
Write-Host ("PSS/SHA256    verify(secret16):         " + $rsa.VerifyData($serverSecret, $sig, $sha, $pss))
Write-Host ("PKCS1/SHA1    verify(secret16):         " + $rsa.VerifyData($serverSecret, $sig, $sha1, $pkcs1))
Write-Host ("PKCS1/SHA256  verify(SHA256(secret16)): " + $rsa.VerifyData((Sha256 $serverSecret), $sig, $sha, $pkcs1))
Write-Host ("PKCS1/SHA256  verify(serverResponse):   " + $rsa.VerifyData($serverResponse, $sig, $sha, $pkcs1))
Write-Host ""
Write-Host ("secret16 hex:         " + (ToHex $serverSecret))
Write-Host ("sig first 32 hex:     " + (ToHex $sig[0..31]))
Write-Host ("serverResponse hex:   " + (ToHex $serverResponse))

