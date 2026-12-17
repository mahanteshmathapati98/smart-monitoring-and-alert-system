# Safe CPU Stress Test for Windows (Runs for 45 seconds then terminates cleanly)
# Use this to verify real windows_exporter -> Prometheus -> Smart Monitor alert generation.
param(
    [int]$DurationSeconds = 45,
    [int]$Workers = [Environment]::ProcessorCount
)

Write-Host "Starting safe CPU stress test with $Workers background jobs for $DurationSeconds seconds..." -ForegroundColor Yellow

$Jobs = @()
for ($i = 0; $i -lt $Workers; $i++) {
    $Jobs += Start-Job -ScriptBlock {
        param($Secs)
        $End = (Get-Date).AddSeconds($Secs)
        while ((Get-Date) -lt $End) {
            [void][Math]::Sqrt(987654321.123456)
        }
    } -ArgumentList $DurationSeconds
}

Start-Sleep -Seconds $DurationSeconds
$Jobs | Wait-Job | Remove-Job -Force
Write-Host "Stress test completed. Monitor dashboard for alert recovery." -ForegroundColor Green
