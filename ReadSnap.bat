@echo off
rem ReadSnap: open index.html in a Chrome app window.
rem PowerShell builds a proper file:/// address (spaces and Korean folder names percent-encoded).
powershell -NoProfile -ExecutionPolicy Bypass -Command "$u = ([System.Uri](Join-Path '%~dp0' 'index.html')).AbsoluteUri; Start-Process chrome -ArgumentList ('--app=' + $u)"
if errorlevel 1 (
  echo Could not start Chrome. Opening index.html with the default browser.
  start "" "%~dp0index.html"
  pause
)
