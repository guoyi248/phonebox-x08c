# Windows current-user DPAPI. No command-line key or plaintext config.
[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
$dir=Join-Path $PSScriptRoot 'private\X08C-Magpie'
$target=Join-Path $dir 'deepseek.dpapi'
[void][System.IO.Directory]::CreateDirectory($dir)
$ptr=[IntPtr]::Zero
try {
    $secure=Read-Host -Prompt 'DeepSeek API Key (masked)' -AsSecureString
    if(!$secure.Length){throw 'Empty input. Previous settings unchanged.'}
    $ptr=[Runtime.InteropServices.Marshal]::SecureStringToGlobalAllocUnicode($secure)
    $plain=[Runtime.InteropServices.Marshal]::PtrToStringUni($ptr,$secure.Length).Trim()
    if($plain -cnotmatch '^sk-[a-zA-Z0-9_-]{12,256}$'){throw 'Invalid key format. Previous settings unchanged.'}
    $bytes=[Text.Encoding]::UTF8.GetBytes($plain)
    $plain=$null
    $protected=[Security.Cryptography.ProtectedData]::Protect($bytes,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
    [IO.File]::WriteAllBytes("$target.new",$protected)
    [IO.File]::Move("$target.new",$target,$true)
    Write-Output 'Saved for the current Windows user. PhoneBox will check the DeepSeek balance automatically.'
} finally {
    if($bytes){[Array]::Clear($bytes,0,$bytes.Length)}
    if($ptr -ne [IntPtr]::Zero){[Runtime.InteropServices.Marshal]::ZeroFreeGlobalAllocUnicode($ptr)}
    if($secure){$secure.Dispose()}
    $plain=$null
}
