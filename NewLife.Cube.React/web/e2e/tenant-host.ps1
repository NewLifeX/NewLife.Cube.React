# 多租户演示宿主启动脚本（E2E 专用）
#
# 多租户开关打开后，匿名注册必须携带租户信息，会影响普通注册/登录用例，
# 因此给租户用例单独准备一份**可丢弃**的宿主与数据库副本：
#   Bin/Tenant/Run   ← 复制 Bin/UserCenter（相对路径 ..\Data 正好指向 Bin/Tenant/Data）
#   Bin/Tenant/Data  ← 复制 Bin/Data（首次运行后 EnableTenant 会写进这份副本，主库不受影响）
$ErrorActionPreference = 'Stop'
$web = Split-Path -Parent $PSCommandPath
$repo = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $web))
$bin = Join-Path $repo 'Bin'
$tenant = Join-Path $bin 'Tenant'
$run = Join-Path $tenant 'Run'
$data = Join-Path $tenant 'Data'

if (-not (Test-Path (Join-Path $run 'UserCenter.exe'))) {
    New-Item -ItemType Directory -Force -Path $tenant | Out-Null
    Copy-Item (Join-Path $bin 'UserCenter') $run -Recurse -Force
}
if (-not (Test-Path (Join-Path $data 'Membership.db'))) {
    Copy-Item (Join-Path $bin 'Data') $data -Recurse -Force
}

$env:CUBE_ENABLE_TENANT = '1'
$env:ASPNETCORE_URLS = 'http://localhost:5051'
Push-Location $run
try {
    & (Join-Path $run 'UserCenter.exe')
}
finally {
    Pop-Location
}
