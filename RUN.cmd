@echo off
setlocal
rem Math Answer Library - one click run (Windows)
rem 1) Start the production server if it is not running
rem 2) Open the app in the default browser

cd /d "%~dp0"
set "URL=http://localhost:3000"

if not exist "node_modules" (
  echo [answer-library] node_modules folder is missing.
  echo [answer-library] This package should include node_modules.
  pause
  exit /b 1
)

powershell -NoProfile -ExecutionPolicy Bypass -Command "if (Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue) { exit 0 } else { exit 1 }"
if not errorlevel 1 goto open

echo [answer-library] Starting server...
start "AnswerLibrary" /min cmd /c "npm.cmd start"

echo [answer-library] Waiting for the server...
powershell -NoProfile -ExecutionPolicy Bypass -Command "for ($i = 0; $i -lt 90; $i++) { try { Invoke-WebRequest -Uri '%URL%' -UseBasicParsing -TimeoutSec 2 | Out-Null; exit 0 } catch { Start-Sleep -Milliseconds 500 } }; exit 1"
if errorlevel 1 (
  echo [answer-library] Failed to start the server.
  echo [answer-library] Check the "AnswerLibrary" window for the error message.
  pause
  exit /b 1
)

:open
start "" %URL%
echo [answer-library] Opened %URL%
echo [answer-library] To stop the server, close the "AnswerLibrary" window or press Ctrl+C there.
