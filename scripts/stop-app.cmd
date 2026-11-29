@echo off
setlocal enabledelayedexpansion
rem Math Answer Library - stop the server on port 3000

set "found="
set "last="
for /f "tokens=5" %%a in ('netstat -ano ^| findstr /C:":3000 " ^| findstr "LISTENING"') do (
  if not "%%a"=="!last!" (
    set "last=%%a"
    taskkill /PID %%a /T /F >nul 2>&1
    set "found=1"
    echo [answer-library] Stopped PID %%a
  )
)
if not defined found echo [answer-library] No server is listening on port 3000.
