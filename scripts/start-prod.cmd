@echo off
setlocal
rem 수학 답지 라이브러리 - 프로덕션 실행 스크립트
rem 작업 스케줄러가 로그온 시 이 파일을 실행합니다.

cd /d "%~dp0.."

if not exist ".next\BUILD_ID" (
  echo [answer-library] 프로덕션 빌드가 없습니다.
  echo [answer-library] 먼저 "npm.cmd run build" 를 실행하세요.
  exit /b 1
)

set NODE_ENV=production
echo [answer-library] 시작: %DATE% %TIME%
call npm.cmd start
echo [answer-library] 종료: %DATE% %TIME% (exit %ERRORLEVEL%)
