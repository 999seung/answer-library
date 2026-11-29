@echo off
setlocal
rem Math Answer Library - app launcher
rem 1) Start the server if it is not running (minimized window)
rem 2) Open the UI in Chrome/Edge app mode

cd /d "%~dp0.."
set "URL=http://localhost:3000"

rem Check whether port 3000 is already listening
powershell -NoProfile -ExecutionPolicy Bypass -Command "if (Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue) { exit 0 } else { exit 1 }"
if not errorlevel 1 goto open

echo [answer-library] Starting server...
start "AnswerLibrary" /min cmd /c "npm.cmd start"

rem Wait up to 45 seconds
powershell -NoProfile -ExecutionPolicy Bypass -Command "for ($i = 0; $i -lt 90; $i++) { try { Invoke-WebRequest -Uri '%URL%' -UseBasicParsing -TimeoutSec 2 | Out-Null; exit 0 } catch { Start-Sleep -Milliseconds 500 } }; exit 1"
if errorlevel 1 (
  echo [answer-library] Failed to start the server.
  echo [answer-library] Check the "AnswerLibrary" window for errors.
  pause
  exit /b 1
)

:open
set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
set "EDGE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE%" set "EDGE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"

if exist "%CHROME%" (
  start "" "%CHROME%" --app=%URL% --window-size=1440,900
  exit /b 0
)
if exist "%EDGE%" (
  start "" "%EDGE%" --app=%URL% --window-size=1440,900
  exit /b 0
)
start "" %URL%
