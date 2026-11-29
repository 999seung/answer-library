# 수학 답지 라이브러리 - 로그온 시 자동 시작 (관리자 권한 불필요)
#
# 작업 스케줄러 등록이 "액세스 거부"로 실패할 때 사용하세요.
# 시작프로그램 폴더에 바로가기를 만들어, 로그온할 때 자동으로 실행합니다.
#
# 사용법:
#   cd C:\answer-library
#   powershell -ExecutionPolicy Bypass -File .\scripts\install-startup-shortcut.ps1
#
# 해제:
#   Remove-Item (Join-Path ([Environment]::GetFolderPath("Startup")) "AnswerLibrary.lnk")

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$cmdPath = Join-Path $PSScriptRoot "start-prod.cmd"
$startup = [Environment]::GetFolderPath("Startup")
$lnkPath = Join-Path $startup "AnswerLibrary.lnk"

if (-not (Test-Path $cmdPath)) {
    throw "start-prod.cmd 를 찾을 수 없습니다: $cmdPath"
}

$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($lnkPath)
$shortcut.TargetPath = $cmdPath
$shortcut.WorkingDirectory = $root
$shortcut.WindowStyle = 7   # 최소화 상태로 실행
$shortcut.Description = "수학 답지 라이브러리 (http://localhost:3000)"
$shortcut.Save()

Write-Host "등록 완료: $lnkPath"
Write-Host "다음 로그온부터 자동으로 실행됩니다. (작업 표시줄에 최소화된 창 하나가 뜹니다)"
Write-Host "지금 바로 실행하려면: Start-Process '$cmdPath' -WorkingDirectory '$root'"
