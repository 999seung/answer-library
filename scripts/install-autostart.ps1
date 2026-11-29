# 수학 답지 라이브러리 - 로그온 시 자동 시작 등록
#
# 사용법 (PowerShell, 관리자 권한 불필요):
#   cd "C:\...\answer-library"
#   powershell -ExecutionPolicy Bypass -File .\scripts\install-autostart.ps1
#
# 해제:
#   Unregister-ScheduledTask -TaskName "AnswerLibrary" -Confirm:$false

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$cmdPath = Join-Path $PSScriptRoot "start-prod.cmd"
$taskName = "AnswerLibrary"

if (-not (Test-Path $cmdPath)) {
    throw "start-prod.cmd 를 찾을 수 없습니다: $cmdPath"
}

$action = New-ScheduledTaskAction -Execute "cmd.exe" `
    -Argument "/c `"$cmdPath`"" `
    -WorkingDirectory $root

$trigger = New-ScheduledTaskTrigger -AtLogOn

$settings = New-ScheduledTaskSettingsSet `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -StartWhenAvailable `
    -RestartCount 3 `
    -RestartInterval (New-TimeSpan -Minutes 1) `
    -ExecutionTimeLimit ([TimeSpan]::Zero)

Register-ScheduledTask `
    -TaskName $taskName `
    -Action $action `
    -Trigger $trigger `
    -Settings $settings `
    -Description "수학 답지 라이브러리 (http://localhost:3000)" `
    -Force | Out-Null

Write-Host "등록 완료: $taskName"
Write-Host "다음 로그온부터 자동으로 실행됩니다."
Write-Host "지금 바로 시작하려면: Start-ScheduledTask -TaskName $taskName"
