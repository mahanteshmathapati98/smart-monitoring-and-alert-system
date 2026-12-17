# ==============================================================================
# Windows Exporter Installation & Firewall Setup Script (Run as Administrator)
# Installs Prometheus windows_exporter on port 9182 so Docker Prometheus can
# scrape real Windows 10/11 host CPU, RAM, Disk, and Network metrics.
# ==============================================================================

$ErrorActionPreference = "Stop"

$ExporterVersion = "0.29.2"
$MsiUrl = "https://github.com/prometheus-community/windows_exporter/releases/download/v$ExporterVersion/windows_exporter-$ExporterVersion-amd64.msi"
$TempMsi = "$env:TEMP\windows_exporter-$ExporterVersion-amd64.msi"

Write-Host "Downloading windows_exporter v$ExporterVersion..." -ForegroundColor Cyan
Invoke-WebRequest -Uri $MsiUrl -OutFile $TempMsi -UseBasicParsing

Write-Host "Installing windows_exporter with cpu, memory, logical_disk, net, os, system collectors..." -ForegroundColor Cyan
$Arguments = "/i `"$TempMsi`" ENABLED_COLLECTORS=cpu,cs,logical_disk,memory,net,os,system,service LISTEN_PORT=9182 /quiet"
Start-Process msiexec.exe -ArgumentList $Arguments -Wait -NoNewWindow

Write-Host "Ensuring Windows Firewall rule for port 9182..." -ForegroundColor Cyan
if (-not (Get-NetFirewallRule -DisplayName "Prometheus Windows Exporter 9182" -ErrorAction SilentlyContinue)) {
    New-NetFirewallRule -DisplayName "Prometheus Windows Exporter 9182" `
        -Direction Inbound -Protocol TCP -LocalPort 9182 -Action Allow | Out-Null
}

Write-Host "Verifying metrics endpoint at http://localhost:9182/metrics ..." -ForegroundColor Cyan
Start-Sleep -Seconds 3
$Response = Invoke-WebRequest -Uri "http://localhost:9182/metrics" -UseBasicParsing
if ($Response.StatusCode -eq 200) {
    Write-Host "SUCCESS: windows_exporter is running and exposing metrics on port 9182." -ForegroundColor Green
} else {
    Write-Host "WARNING: windows_exporter returned HTTP $($Response.StatusCode)." -ForegroundColor Yellow
}
