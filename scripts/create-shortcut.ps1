# 바탕화면 / 시작메뉴에 "수학 답지 라이브러리" 바로가기 만들기
#
# 사용법:
#   powershell -ExecutionPolicy Bypass -File .\scripts\create-shortcut.ps1

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$launcher = Join-Path $PSScriptRoot "launch-app.cmd"
$icon = Join-Path $root "assets\app-icon.ico"

if (-not (Test-Path $launcher)) {
    throw "launch-app.cmd 를 찾을 수 없습니다: $launcher"
}

$shell = New-Object -ComObject WScript.Shell
$targets = @(
    [Environment]::GetFolderPath("Desktop"),
    (Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs")
)

foreach ($dir in $targets) {
    $lnkPath = Join-Path $dir "수학 답지 라이브러리.lnk"
    $shortcut = $shell.CreateShortcut($lnkPath)
    $shortcut.TargetPath = $launcher
    $shortcut.WorkingDirectory = $root
    $shortcut.WindowStyle = 7
    if (Test-Path $icon) {
        $shortcut.IconLocation = "$icon,0"
    }
    $shortcut.Description = "수학 답지 라이브러리"
    $shortcut.Save()
    Write-Host "바로가기 생성: $lnkPath"
}

Write-Host ""
Write-Host "이제 바탕화면의 '수학 답지 라이브러리' 아이콘을 더블클릭하면 실행됩니다."
