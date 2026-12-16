@echo off
setlocal
cd /d "%~dp0"
node columns\release66.cjs
if errorlevel 1 (
  echo Publish failed. Check the project and signing key.
  pause
  exit /b 1
)
echo Published. A connected, visible PB WV 66 checks about every 45 seconds.
echo The PC agent must be running. No USB connection is used.
timeout /t 6 >nul
