@echo off
setlocal
set "PWSH=%ProgramFiles%\PowerShell\7\pwsh.exe"
if not exist "%PWSH%" (
  echo PowerShell 7.5 or newer required.
  pause
  exit /b 1
)
"%PWSH%" -NoLogo -NoProfile -File "%~dp0Set-DeepSeek.ps1"
pause
