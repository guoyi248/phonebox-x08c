# PowerShell 7.5+. Pair over wired USB once. Default start uses Wi-Fi without adb.
param([string]$Magpie=$env:X08C_MAGPIE,[string]$Serial=$env:X08C_SERIAL,
      [switch]$Stop,[switch]$PairUsb,[switch]$AddPages,[switch]$ThreePages)
$ErrorActionPreference='Stop'
$dir=Join-Path $PSScriptRoot 'run'
$app=Join-Path $dir 'Agent\PhoneBoxAgent.exe'
$name='Local\PhoneBox-X08C-WV66-Magpie-18765'
# Serialize manual and logon launches, including the gap between checking
# ports and starting the process. Never hold this lock between retries.
$launchLock=[Threading.Mutex]::new($false,$name+'-launch')
$ownsLock=$false
try {
    try { $ownsLock=$launchLock.WaitOne(20000) }
    catch [Threading.AbandonedMutexException] { $ownsLock=$true }
    if(!$ownsLock){throw 'Another X08C launch is still in progress.'}
if ($Stop) {
    $running=Get-Process -Name PhoneBoxAgent -ErrorAction SilentlyContinue | Where-Object Path -eq $app
    if(!$running){return}
    $ev=[System.Threading.EventWaitHandle]::OpenExisting($name)
    try {[void]$ev.Set()}finally{$ev.Dispose()}
    if(!$running.WaitForExit(18000)){throw 'Dedicated Agent still running.'}
    Write-Output 'Stopped the dedicated X08C agent.'
    return
}
$adb=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\Tools\platform-tools\adb.exe'))
if([string]::IsNullOrWhiteSpace($Serial) -and !$PairUsb){
    $savedProfile=Join-Path $PSScriptRoot 'private\X08C-Magpie\config.json'
    if(Test-Path -LiteralPath $savedProfile){$Serial=(Get-Content -Raw -LiteralPath $savedProfile | ConvertFrom-Json).deviceSerial}
}
if([string]::IsNullOrWhiteSpace($Serial)){throw 'First connect the speaker, then run Pair-USB.cmd.'}
$mag=$null
if(![string]::IsNullOrWhiteSpace($Magpie) -and (Test-Path -LiteralPath $Magpie -PathType Leaf)){
    $mag=(Resolve-Path -LiteralPath $Magpie).Path
}
$pkg='net.oxog.phonebox.panelwv66'
$running=Get-Process -Name PhoneBoxAgent -ErrorAction SilentlyContinue
if($running){
    if(!$PairUsb -and !$AddPages -and !$ThreePages -and @($running).Count -eq 1 -and $running.Path -eq $app){
        Write-Output 'The dedicated X08C Agent is already running.'
        return
    }
    throw 'Stop the current PhoneBoxAgent before starting another instance.'
}
if(![IO.File]::Exists($app)){throw 'Extract the WV66 Magpie Agent zip into run\Agent first.'}
if($PairUsb){
    if(($Serial -match ':') -or (& $adb -s $Serial shell getprop ro.product.model) -ne 'X08C'){throw 'Connect the authorized X08C over USB.'}
    if(!((& $adb -s $Serial shell pm path $pkg) -match '^package:')){throw 'PB WV 66 is not installed.'}
    if((& $adb -s $Serial reverse --list) -match '\btcp:8765\s'){throw 'The device already has a reverse mapping on 8765.'}
}
$ports=[Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners().Port
if($ports -contains 18765 -or $ports -contains 8766){throw 'Port 18765 or 8766 already in use.'}
$profileDir=Join-Path $PSScriptRoot 'private\X08C-Magpie'
[void][IO.Directory]::CreateDirectory($profileDir)
$cfg=Join-Path $profileDir 'config.json'
$linkFile=Join-Path $profileDir 'wifi.json'
if($PairUsb){
    $wlan=& $adb -s $Serial shell ip -4 addr show wlan0 | Out-String
    if($wlan -notmatch '\binet ((?:\d+\.){3}\d+)/24\b'){throw 'Expected Wi-Fi on a /24 home network.'}
    $peer=$Matches[1]
    $subnet=$peer.Substring(0,$peer.LastIndexOf('.')+1)
    $nic=@(Get-NetIPAddress -AddressFamily IPv4 -AddressState Preferred | Where-Object { $_.IPAddress.StartsWith($subnet) -and $_.PrefixLength -eq 24 })
    if($nic.Count -ne 1){throw 'Expected one local interface on the same /24 as X08C.'}
    $link=@{pc=$nic[0].IPAddress;speaker=$peer}
}else{
    if(!(Test-Path -LiteralPath $linkFile)){throw 'Run -PairUsb with the wired speaker once.'}
    $link=Get-Content -Raw -LiteralPath $linkFile|ConvertFrom-Json
    if(!(Get-NetIPAddress -AddressFamily IPv4 -AddressState Preferred | Where-Object IPAddress -eq $link.pc)){throw 'PC address changed. Reconnect USB and run -PairUsb.'}
}
if(![IO.File]::Exists($cfg)){
    if(!$PairUsb){throw 'Initial setup needs -PairUsb.'}
    $ThreePages=$true
    $page=Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $PSScriptRoot 'columns\page.json') | ConvertFrom-Json
    $obj=[ordered]@{
        deviceSerial=$Serial
        adbPath=$adb
        port=18765
        lan=@{enabled=$true;port=8766;browserPanel=$false}
        wifiAdb=@{autoConnect=$false}
        updates=@{auto=$false}
        night=@{enabled=$false}
        display=@{language='zh';homePage='monitor';standby='off';homeScreen=$false;volumeKeys=$false;keepAwake=$false;openOnConnect=$false}
        codexBar=@{providers=@('codex','antigravity');codexLiveQuota=$false}
        pages=@($page)
        shortcuts=@()
    }
    $obj | ConvertTo-Json -Depth 20 | Set-Content -Encoding utf8NoBOM -LiteralPath $cfg
}
$c=Get-Content -Raw -LiteralPath $cfg | ConvertFrom-Json -AsHashtable -DateKind String
if($c.deviceSerial -ne $Serial -or $c.wifiAdb.autoConnect -or $c.adbPath -ne $adb){throw 'Profile does not match device or tool path.'}
if($AddPages){$ThreePages=$true} # Old launchers also use the three-page layout.
if($ThreePages){
    $monitorPage=Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'columns\page.json')|ConvertFrom-Json -AsHashtable
    $layout=Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'columns\three.json')|ConvertFrom-Json -AsHashtable
    . (Join-Path $PSScriptRoot 'columns\Set-X08CShortcuts.ps1')
    Set-X08CShortcuts -Layout $layout -ProfileDir $profileDir
    $monitorPage.icon='📊'
    $c.pages=@($monitorPage)+@($layout.pages)
    $c.shortcuts=$layout.shortcuts
    $c.display.pageBar='bar'
    $c.display.pageBarSide='bottom'
    $c.display.language='zh'
    $c.display.homePage='monitor'
    $c.display.rotationEnabled=$false
}
if($PairUsb){
    $c.lan.enabled=$true
    $c.lan.port=8766
    $c.lan.browserPanel=$false
    $c.lan.extraHosts=@($link.pc)
}
if(!$c.lan.enabled -or $c.lan.port -ne 8766 -or $c.lan.browserPanel){throw 'Expected dedicated Wi-Fi profile. Run -PairUsb.'}
if($PairUsb -or $AddPages -or $ThreePages){
    $backup=Join-Path $profileDir ('config-before-'+(Get-Date -Format yyyyMMdd-HHmmssfff)+'.json')
    Copy-Item -LiteralPath $cfg -Destination $backup
    $c|ConvertTo-Json -Depth 100 | Set-Content -LiteralPath "$cfg.new" -Encoding utf8NoBOM
    [IO.File]::Move("$cfg.new",$cfg,$true)
    $link|ConvertTo-Json | Set-Content -LiteralPath $linkFile -Encoding utf8NoBOM
}
$env:PHONEBOX_WV66_LAN=$link.pc
$env:PHONEBOX_WV66_PEER=$link.speaker
$env:PHONEBOX_WV66_USB=if($PairUsb){'1'}else{'0'}
$env:PHONEBOX_MAGPIE_EXE=$mag
$env:PHONEBOX_AGY_EXE=$null
$agyPath=Join-Path $PSScriptRoot 'tools\agy\agy.exe'
if([IO.File]::Exists($agyPath)){
    $digest='3908c615d207cade5a119d94c91dfd00de7e23013fffa5fc7892911991de0fe9a24bd4b0a68a191fdf0cc510d44eb03dfd1ddd801973ee62bc5218986782a65f'
    if ((Get-FileHash -LiteralPath $agyPath -Algorithm SHA512).Hash -ne $digest) {throw 'Unexpected agy binary'}
    $env:PHONEBOX_AGY_EXE=$agyPath
}
$env:PHONEBOX_WV66_STOP=$name
$proc=Start-Process -FilePath $app -WorkingDirectory (Split-Path $app) -ArgumentList @('--config',('"' + $cfg + '"'),'--port','18765') -PassThru -WindowStyle Hidden -RedirectStandardOutput (Join-Path $profileDir 'stdout.log') -RedirectStandardError (Join-Path $profileDir 'stderr.log')
Write-Output "Dedicated Agent PID $($proc.Id)"
for($n=0;$n -lt 35;$n++){
    if($proc.HasExited){throw "Agent exited $($proc.ExitCode)"}
    if(!$PairUsb){
        try{$lan=Invoke-RestMethod -NoProxy -TimeoutSec 2 -Uri 'http://127.0.0.1:18765/api/lan'}catch{$lan=$null}
        if($lan.active -and $lan.port -eq 8766){Write-Output 'Wi-Fi only. USB transport is off.';return}
        Start-Sleep -Milliseconds 400
        continue
    }
    if((& $adb -s $Serial reverse --list) -match '\btcp:8765\s+tcp:\d+'){
        & $adb -s $Serial shell am start -n "$pkg/net.oxog.phonebox.deskpanel.MainActivity"
        if($LASTEXITCODE -ne 0){throw 'Panel launch failed'}
        return
    }
    Start-Sleep -Seconds 1
}
throw 'Agent started, check Wi-Fi or USB provisioning status.'
} finally {
    if($ownsLock){$launchLock.ReleaseMutex()}
    $launchLock.Dispose()
}
