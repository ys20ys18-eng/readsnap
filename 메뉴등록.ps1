# ReadSnap 오른쪽 버튼 메뉴 등록·지우기. 내 계정 설정(HKCU\Software\Classes)에만 쓰고 관리자 권한이 필요 없다.
#   미리 보기: powershell -ExecutionPolicy Bypass -File 메뉴등록.ps1 -DryRun
#   등록:      powershell -ExecutionPolicy Bypass -File 메뉴등록.ps1
#   지우기:    powershell -ExecutionPolicy Bypass -File 메뉴등록.ps1 -Remove
param([switch]$DryRun, [switch]$Remove)
$ErrorActionPreference = 'Stop'

# 확장자 목록은 core.js kindOf, readsnap_open.py EXTS와 같아야 한다
$exts = '.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp', '.avif', '.ico', '.txt', '.log', '.csv', '.md', '.markdown', '.zip', '.cbz'
$targets = @('Directory', 'Directory\Background') + ($exts | ForEach-Object { "SystemFileAssociations\$_" })
$reg = [Microsoft.Win32.Registry]::CurrentUser

if ($Remove) {
    foreach ($t in $targets) {
        $key = "Software\Classes\$t\shell\ReadSnap"
        if ($DryRun) { "지울 키: HKCU\$key"; continue }
        $reg.DeleteSubKeyTree($key, $false)  # $false: 이미 없으면 그냥 넘어간다
    }
    if (-not $DryRun) { "ReadSnap 메뉴를 지웠습니다 ($($targets.Count)곳)." }
    return
}

# pyw.exe: 공식 파이썬 실행기(창 없음). PATH의 pythonw는 다른 프로그램에 딸린 파이썬(WhisperJAV 등)이 걸릴 수 있다
$py = (Get-Command pyw.exe -ErrorAction SilentlyContinue | Select-Object -First 1).Source
if (-not $py) { throw 'pyw.exe(파이썬 실행기)를 찾지 못했습니다. 파이썬 설치를 확인하세요.' }
$script = Join-Path $PSScriptRoot 'readsnap_open.py'
foreach ($t in $targets) {
    $key = "Software\Classes\$t\shell\ReadSnap"
    $arg = if ($t -eq 'Directory\Background') { '%V' } else { '%1' }  # %V: 폴더 빈 곳에서 누른 경우 그 폴더
    $cmd = "`"$py`" `"$script`" `"$arg`""
    if ($DryRun) { "만들 키: HKCU\$key  →  $cmd"; continue }
    $k = $reg.CreateSubKey($key)  # 이미 있는 다른 값은 건드리지 않는다
    $k.SetValue('', 'ReadSnap으로 열기')
    $k.SetValue('MultiSelectModel', 'Single')  # 여러 개를 고르면 메뉴를 숨긴다(창이 여러 개 뜨는 것 방지)
    $k.CreateSubKey('command').SetValue('', $cmd)
    $k.Close()
}
if (-not $DryRun) { "ReadSnap 메뉴를 등록했습니다 ($($targets.Count)곳). 지우려면 -Remove로 실행하세요." }
