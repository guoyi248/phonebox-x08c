# Open the already installed panel on this profile's authorized USB speaker.
# No installation, pairing, port forwarding, reboot or settings changes.
[CmdletBinding()]
param([switch]$CheckOnly)
$ErrorActionPreference='Stop'
$profileFile=Join-Path $PSScriptRoot 'private\X08C-Magpie\config.json'
$serial=(Get-Content -LiteralPath $profileFile -Encoding UTF8 -Raw|ConvertFrom-Json).deviceSerial
if(!$serial -or $serial -match '[:\s]'){throw 'Expected the existing paired USB speaker profile.'}
$adb=Join-Path $PSScriptRoot '..\Tools\platform-tools\adb.exe'
$pkg='net.oxog.phonebox.panelwv66'
$connected=@(& $adb devices|Where-Object {$_ -match ('^'+[regex]::Escape($serial)+'\s+device\s*$')})
if($connected.Count -ne 1){
    if($CheckOnly){Write-Output 'Waiting for the paired X08C over USB.';return}
    throw 'Connect the original X08C with the USB data cable and try again.'
}
if((& $adb -s $serial shell getprop ro.product.model) -cne 'X08C'){throw 'Unexpected model.'}
if(!((& $adb -s $serial shell pm path $pkg) -match '^package:')){throw 'PB WV 66 is not installed.'}
if($CheckOnly){Write-Output 'Ready to open PB WV 66.';return}
& $adb -s $serial shell am start -W -n "$pkg/net.oxog.phonebox.deskpanel.MainActivity"
if($LASTEXITCODE -ne 0){throw 'Could not open the installed panel.'}
