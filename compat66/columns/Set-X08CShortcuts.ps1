# Only invoked when installing the three-page layout. Leave the normal logon path alone.
function Set-X08CShortcuts([hashtable]$Layout,[string]$ProfileDir){
    $targets=@{
        chatgpt=@{name='ChatGPT';app=$env:X08C_CHATGPT_AUMID;url='https://chatgpt.com/'}
        claude=@{name='Claude';app=$env:X08C_CLAUDE_AUMID;url='https://claude.ai/'}
    }
    $ids='qqmusic','weixin','browser','gravity','explorer','terminal','taskmgr','calc','chatgpt','claude'
    $grid=$Layout.pages[0].widgets | Where-Object type -eq 'shortcuts'
    if(($Layout.shortcuts.id -join ',') -cne ($ids -join ',') -or ($grid.options.ids -join ',') -cne ($ids -join ',')){
        throw 'Unexpected X08C shortcut list.'
    }
    try { $apps=(New-Object -ComObject Shell.Application).NameSpace('shell:AppsFolder') }
    catch { $apps=$null }
    foreach($shortcut in $Layout.shortcuts){
        $target=$targets[$shortcut.id]
        if(!$target){
            $shortcut.cmd=[Environment]::ExpandEnvironmentVariables($shortcut.cmd)
            if(!(Test-Path -LiteralPath $shortcut.cmd -PathType Leaf)){ $shortcut.cmd=$null }
            continue
        }
        # The panel can submit only the ID. Targets are fixed and contain no user-supplied arguments.
        if($shortcut.cmd -cne $target.url -or ($shortcut.Keys | Where-Object {$_ -notin 'id','label','icon','color','cmd'})){
            throw "Unexpected shortcut target: $($shortcut.id)"
        }
        if(!$apps -or !$target.app){continue}
        try { $app=$apps.ParseName($target.app) } catch { continue }
        if(!$app -or $app.Name -cne $target.name){continue}
        $shortcut.cmd='shell:AppsFolder\'+$target.app
        # Package updates move executable paths. Use the registered ID and keep only the local icon.
        try {
            $folder=$app.ExtendedProperty('System.AppUserModel.PackageInstallPath')
            if(!$folder){continue}
            $source=Join-Path $folder 'Assets\Square44x44Logo.png'
            $icons=Join-Path $ProfileDir 'icons'
            $name=$shortcut.id+'.png'
            if(![IO.File]::Exists($source) -or (Get-Item -LiteralPath $source).Length -gt 512KB){continue}
            if([IO.Directory]::Exists($icons) -and [IO.Directory]::GetFiles($icons,$shortcut.id+'.*').Length){continue}
            [void][IO.Directory]::CreateDirectory($icons)
            [IO.File]::Copy($source,(Join-Path $icons $name),$false)
        } catch { Write-Verbose "Using fallback icon for $($shortcut.id)" }
    }
    $Layout.shortcuts=@($Layout.shortcuts | Where-Object { $_.cmd })
    $grid.options.ids=@($Layout.shortcuts.id)
}
