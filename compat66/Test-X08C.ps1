param([string]$Magpie=$env:X08C_MAGPIE,[string]$Serial=$env:X08C_SERIAL,[switch]$CompareMagpie,[switch]$Usb,[switch]$CheckLyrics)
$ErrorActionPreference='Stop'
if($Usb -and [string]::IsNullOrWhiteSpace($Serial)){throw 'Pass -Serial for USB diagnostics.'}
if($CompareMagpie -and [string]::IsNullOrWhiteSpace($Magpie)){throw 'Pass -Magpie to compare quota data.'}
$target=Join-Path $PSScriptRoot 'results\three'
[void][IO.Directory]::CreateDirectory($target)
$label=Get-Date -Format 'yyyyMMdd-HHmmss'
$app=Join-Path $PSScriptRoot 'run\Agent\PhoneBoxAgent.exe'
$current=Get-Process -Name PhoneBoxAgent | Where-Object Path -eq $app
if(!$current){throw 'X08C Agent is not running'}
$listen=Get-NetTCPConnection -State Listen -OwningProcess $current.Id
$link=Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'private\X08C-Magpie\wifi.json') | ConvertFrom-Json
if(!($listen|Where-Object {$_.LocalAddress -eq '127.0.0.1' -and $_.LocalPort -eq 18765}) -or
    !($listen|Where-Object {$_.LocalAddress -eq $link.pc -and $_.LocalPort -eq 8766}) -or
    ($listen|Where-Object {$_.LocalAddress -ne '127.0.0.1' -and ($_.LocalAddress -ne $link.pc -or $_.LocalPort -ne 8766)})){
    throw 'Unexpected agent bindings'
}
function Get-PanelData([string]$route){
    Invoke-RestMethod -Uri ('http://127.0.0.1:18765/api/'+$route) -NoProxy -TimeoutSec 7
}
function Test-X08CLayout($Config,$Rows){
    $pages=$Config.pages
    if($pages.Count -ne 3 -or ($pages.id -join ',') -cne 'monitor,procs,music' -or
        @($pages | Where-Object enabled).Count -ne 3 -or $Config.display.rotationEnabled){
        throw 'Expected the three active X08C pages in order, with rotation off'
    }
    $cards=@($pages[0].widgets | Where-Object id -eq 'codex')
    $opt=$cards[0].options
    if($cards.Count -ne 1 -or $cards[0].type -ne 'quotas' -or $opt.currentOnly -ne $true -or
        $opt.rotate -ne $false -or $opt.providers.Count -ne 1 -or $opt.providers[0] -cne 'codex' -or $opt.widgets){
        throw 'Expected a single Codex current-account quota widget without a carousel'
    }
    $running=@($pages[1].widgets | Where-Object type -eq 'processes')
    $launch=@($pages[1].widgets | Where-Object type -eq 'shortcuts')
    $expectedIds='qqmusic','weixin','browser','gravity','explorer','terminal','taskmgr','calc','chatgpt','claude'
    if($running.Count -ne 1 -or $running[0].options.allowKill -ne $false -or $launch.Count -ne 1 -or
        @($Config.shortcuts).Count -lt 1 -or @($Config.shortcuts).Count -gt $expectedIds.Count -or
        $launch[0].options.columns -ne 2 -or
        ($Config.shortcuts.id -join ',') -cne ($launch[0].options.ids -join ',') -or
        ($Config.shortcuts.id -join ',') -cne (($expectedIds | Where-Object { $_ -cin $Config.shortcuts.id }) -join ',')){
        throw 'Expected the read-only process page and a matching subset of the fixed launchers.'
    }
    $player=@($pages[2].widgets | Where-Object id -eq 'qq')
    if($player.Count -ne 1 -or $player[0].type -ne 'media' -or $player[0].options.qqMusic -ne $true -or
        $player[0].options.source -ne 'pc' -or $player[0].options.shortcut -ne 'qqmusic'){
        throw 'Expected the QQ Music PC widget'
    }
    # Magpie may be starting, temporarily unavailable or have no active account.
    $active=@($Rows | Where-Object { $_.source -eq 'magpie' -and $_.extra -eq '当前登录' })
    if($active.Count -gt 1 -or ($active.Count -eq 1 -and $active[0].id -cnotmatch '^codex@[0-9]{2,}$')){
        throw 'Invalid or ambiguous active Codex selector'
    }
    if($active.Count -eq 1){return $active[0].id}
}
function Get-X08CLyricStatus($Reading,$Media){
    # A time-tagged sheet can be calibrated manually. Only report real session sync here.
    $source=if($Reading.source -cin 'session','window','off'){$Reading.source}else{'unknown'}
    $status=if($Reading.lyricStatus -cin 'local','lrclib','idle','disabled','metadata','missing','searching','instrumental','error'){
        $Reading.lyricStatus
    }else{'unknown'}
    $timed=$false
    $plain=$false
    foreach($line in ([string]$Reading.lrc -split '\r?\n' | Select-Object -First 1200)){
        if($line -match '^\s*(?:\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]\s*)+'){
            if($line.Substring($Matches[0].Length).Trim()){$timed=$true;break}
        }elseif($line.Trim() -and $line -notmatch '^\s*\['){$plain=$true}
    }
    $session=$source -eq 'session' -and $Media.app -ceq 'QQ 音乐' -and $Media.durMs -gt 0 -and
        $Media.title -and $Media.title -ceq $Reading.title -and (!$Media.artist -or $Media.artist -ceq $Reading.artist)
    [ordered]@{
        playerSource=$source; lyricStatus=$status; hasLyrics=($timed -or $plain)
        hasTimeTags=$timed; syncAvailable=($session -and $timed)
        coverAvailable=[bool]$Reading.coverId; localCalibration=(!$session -and $timed)
    }
}
$expected=if($Usb){'USB'}else{'Wi-Fi'}
function Get-X08CSession {
    $row=Get-PanelData phones | ForEach-Object {$_} | Where-Object { $_.model -match 'X08C' -and $_.via -eq $expected } | Select-Object -First 1
    if (!$row -or ([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()-$row.lastSeen) -gt 75000){throw "No recent X08C session over $expected"}
    $row
}
$phone=Get-X08CSession
$before=$phone.lastSeen
$lan=Get-PanelData lan
if(!$lan.active -or $lan.restartNeeded -or $lan.port -ne 8766){throw 'Wi-Fi panel unavailable'}
if($Usb){
    $adb=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\Tools\platform-tools\adb.exe')).Path
    $tunnel=& $adb -s $Serial reverse --list
    if(!($tunnel -match 'tcp:8765 tcp:(\d+)')){throw 'USB tunnel missing'}
    $port=[int]([regex]::Match(($tunnel -join ' '),'tcp:8765 tcp:(\d+)').Groups[1].Value)
    if($port -eq 18765 -or $port -eq 8766 -or $listen.LocalPort -notcontains $port){throw 'USB tunnel is not using the dedicated Agent'}
}else{
    if(@($listen).Count -ne 2){throw 'Expected Wi-Fi and local management only'}
    $streams=Join-Path $PSScriptRoot 'private\X08C-Magpie\stdout.log'
    if(!(Select-String -LiteralPath $streams -SimpleMatch -Quiet 'live stream opened (phone, Wi-Fi)')){throw 'No authenticated Wi-Fi stream'}
}
$first=(Get-PanelData state).pc
$p=(Get-PanelData quotas).providers
$codex=@($p|Where-Object source -eq 'magpie')
$ag=$p|Where-Object id -eq 'antigravity'
$pushed=(Get-PanelData push).items
$items=$pushed.'codex-accounts'.data
$ds=$pushed.'deepseek-balance'
$pub=(Get-PanelData config).config
$activeId=Test-X08CLayout $pub $codex
if(($pushed,$pub,$p|ConvertTo-Json -Depth 80 -Compress) -cmatch 'sk-[a-zA-Z0-9_-]{24,}'){throw 'Unexpected secret-like field in published data'}
$listMatches=0
for($index=0;$index -lt [Math]::Min($codex.Count,$items.Count);$index++){
    $item=$items[$index]
    $row=$codex[$index]
    $usage=@([regex]::Matches($item.value,'(\d+)%') | ForEach-Object {[int]$_.Groups[1].Value})
    if($usage.Count -eq 2 -and $row.limits.Count -eq 2 -and $item.left5h -eq [Math]::Round(100-$row.limits[0].percent,[MidpointRounding]::AwayFromZero) -and
        $item.left7d -eq [Math]::Round(100-$row.limits[1].percent,[MidpointRounding]::AwayFromZero) -and $item.label.Contains($row.id.Substring(6)) -and
        $item.label.Contains($row.plan) -and $item.label.StartsWith('●') -eq ($row.extra -eq '当前登录')){$listMatches++}
}
$matchCount=$null
$matchedWindows=$null
$matchedUsage=$null
$rolling=$null
$maxSampleGap=$null
$sourceCount=$null
if($CompareMagpie){
    $raw=& $Magpie accounts codex --json 2>$null | Out-String
    try { $source=@(ConvertFrom-Json -InputObject $raw -AsHashtable -ErrorAction Stop | Where-Object { $_.agent -eq 'codex' -and $_.on -ne $false }) }
    catch { throw 'Magpie output could not be parsed' }
    $matchedWindows=0
    $matchedUsage=0
    $rolling=0
    $maxSampleGap=0
    $sourceCount=$source.Count
    $matchCount=0
    for($i=0;$i -lt [Math]::Min($codex.Count,$source.Count);$i++){
        $row=$source[$i]
        $panel=$codex[$i]
        $matchesForRow=0
        $sampleGap=$null
        if($row.readAt -and $panel.updatedAt){
            $sampleGap=([DateTimeOffset]$row.readAt).ToUnixTimeMilliseconds()-[long]$panel.updatedAt
            $maxSampleGap=[Math]::Max([long]$maxSampleGap,[Math]::Abs($sampleGap))
        }
        foreach($w in $row.windows){
            $sec=switch($w.name){'5 hours'{18000}'7 days'{604800}default{0}}
            $window=$panel.limits|Where-Object windowSec -eq $sec
            if($window -and $w.used -eq $window.percent){
                $matchedUsage++
                if(!$w.resetsAt -or !$window.resetsAt){continue}
                $delta=([DateTimeOffset]$w.resetsAt).ToUnixTimeMilliseconds()-[long]$window.resetsAt
                # Empty windows can be relative to the time of the read. Count these separately.
                if([Math]::Abs($delta) -lt 2000){
                    $matchesForRow++
                    $matchedWindows++
                }elseif($null -ne $sampleGap -and $w.used -eq 0 -and [Math]::Abs($delta-$sampleGap) -lt 2000){
                    $rolling++
                }
            }
        }
        if($matchesForRow -eq 2 -and $row.plan -eq $panel.plan -and (($panel.extra -eq '当前登录') -eq [bool]$row.active)){$matchCount++}
    }
    $raw=$null
    $source=$null
}
$lyrics=$null
if($CheckLyrics){
    # This endpoint can start a search when the PC's local opt-in flag is set.
    $lyricRoute='lyrics?qq=1&widget=music%2Fqq'
    $reading=Get-PanelData $lyricRoute
}
Start-Sleep -Seconds 4
if($CheckLyrics){
    if($reading.lyricStatus -eq 'searching'){$reading=Get-PanelData $lyricRoute}
    $lyrics=Get-X08CLyricStatus $reading (Get-PanelData media).media
    $reading=$null
}
$last=(Get-PanelData state).pc
if($last.seq -le $first.seq){throw 'No new system sample'}
$phone=Get-X08CSession
$screen=$null
if(!$Usb){
    $peer=Get-NetTCPConnection -OwningProcess $current.Id -LocalAddress $link.pc -LocalPort 8766 -RemoteAddress $link.speaker -State Established -ErrorAction SilentlyContinue
    if(!$peer){throw 'No active LAN connection from the paired speaker'}
}else{
$memory=(& $adb -s $Serial shell cat /proc/meminfo | Select-String 'MemAvailable:').ToString()
$pss=(& $adb -s $Serial shell dumpsys meminfo net.oxog.phonebox.panelwv66 | Select-String '^\s*TOTAL\s+\d+' | Select-Object -First 1).ToString()
$storage=(& $adb -s $Serial shell df -k /data | Select-Object -Last 1) -split '\s+'
$focus=(& $adb -s $Serial shell dumpsys window windows | Select-String 'mCurrentFocus').ToString()
if(!$CheckLyrics -and $focus.Contains('net.oxog.phonebox.panelwv66/') -and (($p,$items|ConvertTo-Json -Depth 20 -Compress) -notmatch '[\w.]+@[\w.]+\.[a-z]+')){
    $screen=$label+'.png'
    $capture=[Diagnostics.ProcessStartInfo]::new($adb,"-s $Serial exec-out screencap -p")
    $capture.UseShellExecute=$false
    $capture.RedirectStandardOutput=$true
    $capture.CreateNoWindow=$true
    $proc=[Diagnostics.Process]::Start($capture)
    $file=[IO.File]::Create((Join-Path $target $screen))
    try{$proc.StandardOutput.BaseStream.CopyTo($file);$proc.WaitForExit()}finally{$file.Dispose();$proc.Dispose()}
}
}
$wireless=Get-PanelData panel66
$report=[ordered]@{
    timestamp=(Get-Date -Format o)
    uptimeSeconds=[Math]::Round(((Get-Date)-$current.StartTime).TotalSeconds)
    model=$phone.model; transport=$phone.via; webview=$phone.webView; viewport=$phone.viewport
    firstSeenSample=$before; lastSeen=$phone.lastSeen; usbTransport=[bool]$Usb
    lanPort=$lan.port; pairedIpConnected=if(!$Usb){[bool]$peer}else{$null}
    listeningPorts=@($listen.LocalPort|Sort-Object); managementLocalOnly=$true
    uiPublished=$wireless.version; uiActive=$wireless.speaker.active; uiState=$wireless.speaker.state
    uiAckAt=$wireless.speaker.at; uiCurrent=($wireless.speaker.state -eq 'ready' -and $wireless.speaker.active -eq $wireless.version)
    pages=@($pub.pages|Where-Object enabled|ForEach-Object id); pageBar=$pub.display.pageBar
    processKillAllowed=($pub.pages[1].widgets|Where-Object type -eq 'processes').options.allowKill
    page=$pub.pages[0].id; widgets=$pub.pages[0].widgets.Count
    currentOnly=$true; activeCodexId=$activeId; lyrics=$lyrics
    deepSeekBalanceVisible=([string]$ds.data.value -match '^[¥$]-?\d+\.\d{2,}$')
    deepSeekReadAt=$ds.at
    deepSeekEstimateVisible=([string]$pushed.'deepseek-today'.data.value -match '^[¥$]\d+\.\d{2}$' -and $pushed.'deepseek-today'.data.sub -match '估算')
    shortcuts=@($pub.shortcuts.id)
    enabledCodex=$codex.Count; team=@($codex|Where-Object plan -eq 'Team').Count
    plus=@($codex|Where-Object plan -eq 'Plus').Count
    windows=($codex.limits|Measure-Object).Count; listRows=$items.Count; listMatches=$listMatches
    codexErrors=@($codex|Where-Object error).Count
    newestMagpieRead=($codex.updatedAt|Measure-Object -Maximum).Maximum
    sourceCount=$sourceCount; matchingRows=$matchCount; matchingWindows=$matchedWindows
    matchingUsage=$matchedUsage; relativeEmptyWindows=$rolling; maxSampleGapMs=$maxSampleGap
    antigravityWindows=$ag.limits.Count; antigravityError=[bool]$ag.error
    antigravitySource=$ag.source; antigravityWithReset=@($ag.limits|Where-Object resetsAt).Count
    antigravityGemini=@($ag.limits|Where-Object label -match 'Gemini').Count
    antigravityClaudeGpt=@($ag.limits|Where-Object label -match 'Claude/GPT').Count
    antigravityUpdated=$ag.updatedAt; pcSeq=@($first.seq,$last.seq)
}
if($Usb){
    $report.memAvailableMiB=[Math]::Round([int]([regex]::Match($memory,'\d+').Value)/1024,1)
    $report.panelPssMiB=[Math]::Round([int]([regex]::Match($pss,'\d+').Value)/1024,1)
    $report.dataAvailableGiB=[Math]::Round([long]$storage[3]/1MB,2)
    $report.screenshot=$screen
}
$result=$report | ConvertTo-Json -Depth 5
$result | Set-Content -LiteralPath (Join-Path $target ($label+'.json')) -Encoding utf8NoBOM
$result
