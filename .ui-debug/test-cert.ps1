$ErrorActionPreference = 'Stop'
try {
  $c = New-SelfSignedCertificate -Subject 'CN=pc-debug-client' -KeyAlgorithm RSA -KeyLength 2048 -CertStoreLocation 'Cert:\CurrentUser\My' -NotAfter (Get-Date).AddDays(7)
  Write-Output ('OK thumbprint=' + $c.Thumbprint + ' RawDataLen=' + $c.RawData.Length)
} catch {
  Write-Output ('ERR: ' + $_.Exception.Message)
}
