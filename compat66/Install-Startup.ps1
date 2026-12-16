#requires -Version 7.5
# Manage only this project's current-user logon shortcut.
[CmdletBinding(DefaultParameterSetName='Install')]
param(
    [Parameter(ParameterSetName='Check',Mandatory)][switch]$Check,
    [Parameter(ParameterSetName='Remove',Mandatory)][switch]$Uninstall
)
$ErrorActionPreference='Stop'
$startupDir=[Environment]::GetFolderPath('Startup')
if(!$startupDir){throw 'Startup folder is not available.'}
$shortcut=Join-Path $startupDir 'PhoneBox X08C Wi-Fi.lnk'
$entry=Join-Path $PSScriptRoot 'Start-WiFi.cmd'
$logon=Join-Path $PSScriptRoot 'Logon-WiFi.ps1'
$pwsh=Join-Path $PSHOME 'pwsh.exe'
$arguments='-NoLogo -NoProfile -NonInteractive -WindowStyle Hidden -File "'+$logon+'"'
$description='PhoneBox X08C Wi-Fi (PB WV 66)'
$shell=New-Object -ComObject WScript.Shell

function Get-X08CStartupHash([string]$Path){
    if(!(Test-Path -LiteralPath $Path)){return 'absent'}
    $item=Get-Item -LiteralPath $Path -Force
    if($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)){return 'other'}
    (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash
}
function Get-X08CShortcutState {
    if(!(Test-Path -LiteralPath $shortcut)){return 'absent'}
    if((Get-X08CStartupHash $shortcut) -eq 'other'){return 'other'}
    $link=$shell.CreateShortcut($shortcut)
    if($link.TargetPath -eq $pwsh -and $link.Arguments -ceq $arguments -and
       $link.WorkingDirectory -eq $PSScriptRoot -and $link.Description -ceq $description -and
       $link.WindowStyle -eq 7){return 'installed'}
    'other'
}
function Get-X08CStartupStatus {
    [pscustomobject]@{
        startup=Get-X08CShortcutState
        shortcut=$shortcut
        launcherReady=([IO.File]::Exists($entry) -and [IO.File]::Exists($pwsh) -and
            [IO.File]::Exists($logon) -and [IO.File]::Exists((Join-Path $PSScriptRoot 'Start-X08C.ps1')) -and
            [IO.File]::Exists((Join-Path $PSScriptRoot 'run\Agent\PhoneBoxAgent.exe')))
    }
}
$status=Get-X08CStartupStatus
if($Check){return $status}
if($status.startup -eq 'other'){throw 'A different Startup file has the same name. Leaving it untouched.'}
if($Uninstall){
    if($status.startup -eq 'installed'){Remove-Item -LiteralPath $shortcut}
    return Get-X08CStartupStatus
}
if(!$status.launcherReady){throw 'Incomplete X08C installation. Check the project scripts, Agent and PowerShell.'}
if($status.startup -eq 'absent'){
    $link=$shell.CreateShortcut($shortcut)
    $link.TargetPath=$pwsh
    $link.Arguments=$arguments
    $link.WorkingDirectory=$PSScriptRoot
    $link.Description=$description
    $link.WindowStyle=7
    $link.Save()
}
$status=Get-X08CStartupStatus
if($status.startup -ne 'installed'){
    throw 'Could not verify the logon shortcut.'
}
$status
