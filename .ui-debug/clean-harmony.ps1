$ErrorActionPreference = 'Stop'
try {
    Stop-Service SunshineService -Force
    Start-Sleep 3
    $path = 'D:\Sunshine\config\sunshine_state.json'
    Copy-Item $path "$path.bak" -Force
    & "E:\DevEco Studio\tools\node\node.exe" "E:\dev\harmony_workspace\SunshineClient\.ui-debug\dedupe-devices.js"
    Start-Service SunshineService
    Write-Output "DEDUPE DONE, service restarted"
} catch {
    Write-Output "ERROR: $($_.Exception.Message)"
    try { Start-Service SunshineService } catch {}
}
