$ErrorActionPreference = "Stop"

$ProjectRoot = Split-Path -Parent $PSScriptRoot
$Binary = Join-Path $ProjectRoot "bin\mediamtx.exe"
$Config = Join-Path $ProjectRoot "mediamtx\mediamtx.yml"
$EnvFile = Join-Path $ProjectRoot ".env"
$RecordPath = "./recordings/%path/%Y-%m-%d_%H-%M-%S-%f"
$RequiredKeys = @("CAM1_RTSP_URL", "CAM1_SUB_RTSP_URL", "HOST_LAN_IP")

if (-not (Test-Path $Binary)) {
    throw "mediamtx.exe not found at $Binary"
}

if (-not (Test-Path $EnvFile)) {
    throw ".env not found at $EnvFile"
}

if (-not (Get-Command ffmpeg -ErrorAction SilentlyContinue)) {
    throw "ffmpeg not found in PATH; it relays the video-only stream (winget install Gyan.FFmpeg)"
}

$Settings = @{}
Get-Content $EnvFile | Where-Object { $_ -match "^\s*[^#].*=" } | ForEach-Object {
    $Key, $Value = $_ -split "=", 2
    $Settings[$Key.Trim()] = $Value.Trim()
}

$Missing = $RequiredKeys | Where-Object { -not $Settings[$_] }
if ($Missing) {
    throw "Missing keys in .env: $($Missing -join ', ')"
}

$env:MTX_PATHS_CAM1SRC_SOURCE = $Settings["CAM1_RTSP_URL"]
$env:MTX_PATHS_CAM1SUB_SOURCE = $Settings["CAM1_SUB_RTSP_URL"]
$env:MTX_WEBRTCADDITIONALHOSTS = $Settings["HOST_LAN_IP"]
$env:MTX_PATHDEFAULTS_RECORDPATH = $RecordPath

Set-Location $ProjectRoot
& $Binary $Config
