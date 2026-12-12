@echo off
rem ReadSnap: open index.html in a Chrome app window
start "" chrome --app="file:///%~dp0index.html"
if errorlevel 1 start "" "%ProgramFiles%\Google\Chrome\Application\chrome.exe" --app="file:///%~dp0index.html"
