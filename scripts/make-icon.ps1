# 앱 아이콘(assets/app-icon.ico) 생성 스크립트
# Windows PowerShell 5.1의 System.Drawing만 사용합니다. (추가 설치 없음)
#
# 사용법:
#   powershell -ExecutionPolicy Bypass -File .\scripts\make-icon.ps1

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$assets = Join-Path $root "assets"
New-Item -ItemType Directory -Force -Path $assets | Out-Null
$icoPath = Join-Path $assets "app-icon.ico"

$size = 256
$bmp = New-Object System.Drawing.Bitmap($size, $size)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
$g.Clear([System.Drawing.Color]::Transparent)

# 둥근 사각형 배경
$pad = 10
$radius = 52
$side = $size - ($pad * 2)
$path = New-Object System.Drawing.Drawing2D.GraphicsPath
$path.AddArc($pad, $pad, $radius, $radius, 180, 90)
$path.AddArc($pad + $side - $radius, $pad, $radius, $radius, 270, 90)
$path.AddArc($pad + $side - $radius, $pad + $side - $radius, $radius, $radius, 0, 90)
$path.AddArc($pad, $pad + $side - $radius, $radius, $radius, 90, 90)
$path.CloseFigure()

$rect = New-Object System.Drawing.Rectangle($pad, $pad, $side, $side)
$brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    $rect,
    [System.Drawing.Color]::FromArgb(59, 130, 246),
    [System.Drawing.Color]::FromArgb(29, 78, 216),
    55
)
$g.FillPath($brush, $path)

# 가운데 "답"
$font = New-Object System.Drawing.Font(
    "Malgun Gothic", 128,
    [System.Drawing.FontStyle]::Bold,
    [System.Drawing.GraphicsUnit]::Pixel
)
$format = New-Object System.Drawing.StringFormat
$format.Alignment = [System.Drawing.StringAlignment]::Center
$format.LineAlignment = [System.Drawing.StringAlignment]::Center
$textRect = New-Object System.Drawing.RectangleF(0, -8, $size, $size)
$g.DrawString("답", $font, [System.Drawing.Brushes]::White, $textRect, $format)

# PNG로 인코딩
$ms = New-Object System.IO.MemoryStream
$bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
$png = $ms.ToArray()

# ICO 컨테이너에 PNG 1장 넣기 (256x256)
$fs = [System.IO.File]::Create($icoPath)
$bw = New-Object System.IO.BinaryWriter($fs)
$bw.Write([UInt16]0)      # reserved
$bw.Write([UInt16]1)      # type: icon
$bw.Write([UInt16]1)      # image count
$bw.Write([Byte]0)        # width 256
$bw.Write([Byte]0)        # height 256
$bw.Write([Byte]0)        # color count
$bw.Write([Byte]0)        # reserved
$bw.Write([UInt16]1)      # planes
$bw.Write([UInt16]32)     # bit count
$bw.Write([UInt32]$png.Length)
$bw.Write([UInt32]22)     # offset
$bw.Write($png)
$bw.Flush()
$bw.Close()

$g.Dispose()
$bmp.Dispose()
$font.Dispose()
$brush.Dispose()
$path.Dispose()
$ms.Dispose()

Write-Host "아이콘 생성 완료: $icoPath ($($png.Length) bytes)"
