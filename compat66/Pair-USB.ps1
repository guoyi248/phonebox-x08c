#requires -Version 7.5
# Starts only the dedicated Agent, after a verified USB pairing.
$ErrorActionPreference='Stop'
$pkg='net.oxog.phonebox.panelwv66'
$launcher=Join-Path $PSScriptRoot 'Start-X08C.ps1'
$adb=Join-Path $PSScriptRoot '..\Tools\platform-tools\adb.exe'
if(!(Test-Path -LiteralPath $adb -PathType Leaf)){
    throw 'Extract the official Android platform-tools to Tools\platform-tools first. See BUILD.md.'
}
if(Get-Process -Name PhoneBoxAgent -ErrorAction SilentlyContinue){throw 'Exit the running Agent first. For this package use .\Start-X08C.ps1 -Stop.'}
if(!(Test-Path -LiteralPath (Join-Path $PSScriptRoot 'run\Agent\PhoneBoxAgent.exe') -PathType Leaf)){
    throw 'Extract the dedicated Agent to run\Agent before pairing.'
}
$targets=@(& $adb devices | ForEach-Object { if($_ -match '^([^\s:]+)\s+device(?:\s|$)'){ $Matches[1] } })
if($LASTEXITCODE -ne 0 -or $targets.Count -ne 1){throw 'Connect exactly one USB device, approve USB debugging on it and try again.'}
$serial=$targets[0]
$model=(& $adb -s $serial shell getprop ro.product.model | Out-String).Trim()
if($LASTEXITCODE -ne 0 -or $model -cne 'X08C'){throw 'Only Redmi X08C is supported.'}
$profileFile=Join-Path $PSScriptRoot 'private\X08C-Magpie\config.json'
if(Test-Path -LiteralPath $profileFile){
    $saved=Get-Content -LiteralPath $profileFile -Raw | ConvertFrom-Json
    if($saved.deviceSerial -cne $serial){throw 'This folder belongs to another speaker. Use a fresh extraction.'}
}
$present=& $adb -s $serial shell pm path $pkg
if(!($present -match '^package:')){
    $apk=Join-Path $PSScriptRoot 'dist\PhoneBox-0.11.3-X08C-WV66-three.apk'
    if(!(Test-Path -LiteralPath $apk -PathType Leaf) -or !(Test-Path -LiteralPath "$apk.sha256" -PathType Leaf)){
        throw 'Run Build-Local.ps1 first to create the three-page APK and SHA-256 file.'
    }
    $hash=(Get-Content -LiteralPath "$apk.sha256" -Raw).Trim() -split '\s+'
    if($hash.Count -ne 2 -or $hash[1] -cne [IO.Path]::GetFileName($apk) -or
       $hash[0] -notmatch '^[0-9a-f]{64}$' -or (Get-FileHash -Algorithm SHA256 -LiteralPath $apk).Hash -ne $hash[0]){
        throw 'APK checksum mismatch. Rebuild the local APK.'
    }
    $choice=Read-Host 'Install PB WV 66 on the connected X08C? [y/N]'
    if($choice -ne 'y'){throw 'Installation cancelled.'}
    & $adb -s $serial install $apk
    if($LASTEXITCODE -ne 0){throw 'Installation did not complete. No uninstall is attempted.'}
}
Write-Host 'Connecting using USB. Keep the panel open and both devices on the same home network.'
& $launcher -PairUsb -ThreePages -Serial $serial
$log=Join-Path $PSScriptRoot 'private\X08C-Magpie\stdout.log'
$ok=$false
try {
    for($i=0;$i -lt 80;$i++){
        if((Test-Path -LiteralPath $log) -and (Select-String -LiteralPath $log -SimpleMatch -Quiet 'X08C Wi-Fi settings served over authenticated USB')){ $ok=$true;break }
        Start-Sleep -Seconds 1
    }
    if(!$ok){throw 'No USB pairing acknowledgement. Open PB WV 66, then retry Pair-USB.cmd.'}
    Start-Sleep -Seconds 3
} finally {
    & $launcher -Stop
}
Write-Host 'USB setup acknowledged. Switching to the local Wi-Fi connection.'
& $launcher -Serial $serial
$online=$false
for($i=0;$i -lt 70;$i++){
    if((Test-Path -LiteralPath $log) -and (Select-String -LiteralPath $log -SimpleMatch -Quiet 'live stream opened (phone, Wi-Fi)')){ $online=$true;break }
    Start-Sleep -Seconds 1
}
if(!$online){throw 'Wi-Fi not confirmed. Reopen PB WV 66 and check the home network before unplugging.'}
$state=& (Join-Path $PSScriptRoot 'Test-X08C.ps1') | ConvertFrom-Json
if(!$state.pairedIpConnected -or $state.pcSeq[1] -le $state.pcSeq[0]){throw 'No live wireless update yet. Try .\Test-X08C.ps1 again.'}
Write-Host 'Wi-Fi live. USB data cable can be removed. Keep speaker power connected.' -ForegroundColor Green
