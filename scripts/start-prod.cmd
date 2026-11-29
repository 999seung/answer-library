@echo off
setlocal
rem Math Answer Library - production start script
rem Used by the startup shortcut.

cd /d "%~dp0.."

if not exist ".next\BUILD_ID" (
  echo [answer-library] Production build not found.
  echo [answer-library] Run "npm.cmd run build" first.
  exit /b 1
)

set NODE_ENV=production
echo [answer-library] start: %DATE% %TIME%
call npm.cmd start
echo [answer-library] exit: %DATE% %TIME% (code %ERRORLEVEL%)
