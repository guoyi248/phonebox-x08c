#requires -Version 7.5
# Current user's logon shortcut. The same launcher handles manual starts and
# validates the configured addresses. Never pair, change profiles or use ADB.
$ErrorActionPreference='Stop'
$launcher=Join-Path $PSScriptRoot 'Start-X08C.ps1'
$profileDir=Join-Path $PSScriptRoot 'private\X08C-Magpie'
$statusFile=Join-Path $profileDir 'logon-status.json'
function Write-X08CLogonStatus([string]$state) {
    # Do not log raw launcher exceptions or command output.
    try {
        [ordered]@{time=Get-Date -Format o; state=$state; attempt=$attempt} |
            ConvertTo-Json | Set-Content -LiteralPath $statusFile -Encoding utf8NoBOM
    } catch {}
}

# Windows may run the shortcut before DHCP, the network adapter or WMI is
# ready. Retry for up to three minutes. A late manual start is a success too.
$clock=[Diagnostics.Stopwatch]::StartNew()
$attempt=0
while($attempt -lt 20 -and $clock.Elapsed.TotalSeconds -lt 180){
    $attempt++
    try {
        $null=& $launcher
        Write-X08CLogonStatus 'running'
        return
    } catch {
        if($attempt -eq 20 -or !(Test-Path -LiteralPath $launcher -PathType Leaf) -or
           (Get-Process -Name PhoneBoxAgent -ErrorAction SilentlyContinue)){break}
        Write-X08CLogonStatus 'retrying'
        $delay=[Math]::Min(12,$attempt*2)
        $left=[Math]::Floor(180-$clock.Elapsed.TotalSeconds)
        if($left -lt 1){break}
        Start-Sleep -Seconds ([Math]::Min([double]$delay,$left))
    }
}
Write-X08CLogonStatus 'failed'
throw 'Unable to start the dedicated Agent. Run Start-WiFi.cmd for details.'
