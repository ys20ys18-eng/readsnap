# ReadSnap 오른쪽 버튼 메뉴 등록·지우기. 내 계정 설정(HKCU\Software\Classes)에만 쓰고 관리자 권한이 필요 없다.
#   미리 보기: powershell -ExecutionPolicy Bypass -File menu_register.ps1 -DryRun
#   등록:      powershell -ExecutionPolicy Bypass -File menu_register.ps1
#   지우기:    powershell -ExecutionPolicy Bypass -File menu_register.ps1 -Remove
param([switch]$DryRun, [switch]$Remove)
$ErrorActionPreference = 'Stop'

# 확장자 목록은 core.js kindOf, readsnap_open.py EXTS와 같아야 한다
$exts = '.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp', '.avif', '.ico', '.txt', '.log', '.csv', '.md', '.markdown', '.zip', '.cbz'
$targets = @('Directory', 'Directory\Background') + ($exts | ForEach-Object { "SystemFileAssociations\$_" })
$reg = [Microsoft.Win32.Registry]::CurrentUser
$prog = 'Software\Classes\ReadSnap.File'  # "연결 프로그램" 목록에 뜨는 ReadSnap 전용 키(ProgID)

if ($Remove) {
    foreach ($t in $targets) {
        $key = "Software\Classes\$t\shell\ReadSnap"
        if ($DryRun) { "지울 키: HKCU\$key"; continue }
        $reg.DeleteSubKeyTree($key, $false)  # $false: 이미 없으면 그냥 넘어간다
    }
    foreach ($e in $exts) {
        if ($DryRun) { "지울 값: HKCU\Software\Classes\$e\OpenWithProgids\ReadSnap.File"; continue }
        $k = $reg.OpenSubKey("Software\Classes\$e\OpenWithProgids", $true)
        if ($k) { $k.DeleteValue('ReadSnap.File', $false); $k.Close() }  # 다른 프로그램 후보 값은 그대로 둔다
    }
    if ($DryRun) { "지울 키: HKCU\$prog" } else { $reg.DeleteSubKeyTree($prog, $false) }
    if (-not $DryRun) { "ReadSnap 메뉴를 지웠습니다 ($($targets.Count)곳)." }
    return
}

# pyw.exe: 공식 파이썬 실행기(창 없음). PATH의 pythonw는 다른 프로그램에 딸린 파이썬(WhisperJAV 등)이 걸릴 수 있다
$py = (Get-Command pyw.exe -ErrorAction SilentlyContinue | Select-Object -First 1).Source
if (-not $py) { throw 'pyw.exe(파이썬 실행기)를 찾지 못했습니다. 파이썬 설치를 확인하세요.' }
$script = Join-Path $PSScriptRoot 'readsnap_open.py'

function Add-OpenWith($cmd) {  # "연결 프로그램" 목록에 ReadSnap 추가. 기본 앱은 바꾸지 않는다(사용자가 직접 "항상" 선택)
    if ($DryRun) { "만들 키: HKCU\$prog  →  $cmd"; $exts | ForEach-Object { "만들 값: HKCU\Software\Classes\$_\OpenWithProgids\ReadSnap.File" }; return }
    $k = $reg.CreateSubKey($prog)
    $k.SetValue('', 'ReadSnap 문서')
    $k.CreateSubKey('Application').SetValue('ApplicationName', 'ReadSnap')
    $open = $k.CreateSubKey('shell\open')
    $open.SetValue('FriendlyAppName', 'ReadSnap')
    $open.CreateSubKey('command').SetValue('', $cmd)
    $chrome = (Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe' -ErrorAction SilentlyContinue).'(default)'
    if ($chrome) { $k.CreateSubKey('DefaultIcon').SetValue('', "$chrome,0") }  # 아이콘: 크롬 모양(없으면 생략)
    $k.Close()
    foreach ($e in $exts) { $w = $reg.CreateSubKey("Software\Classes\$e\OpenWithProgids"); $w.SetValue('ReadSnap.File', ''); $w.Close() }
}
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
Add-OpenWith "`"$py`" `"$script`" `"%1`""
if (-not $DryRun) { "ReadSnap 메뉴를 등록했습니다 ($($targets.Count)곳). 지우려면 -Remove로 실행하세요." }
