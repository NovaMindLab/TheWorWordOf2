@echo off
setlocal
set "GAME_DIR=%~dp0"
rem Start vault-relay (phone QR biometric relay) in hidden window
powershell -NoProfile -WindowStyle Hidden -Command "Start-Process -FilePath 'node' -ArgumentList '\"%GAME_DIR%vault-relay.js\"' -WindowStyle Hidden" >nul 2>&1
ping -n 2 127.0.0.1 >nul
set "URL=file:///%GAME_DIR:\=/%index.html"
set "EDGE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if exist "%EDGE%" (
  start "" "%EDGE%" --app="%URL%" --window-size=1440,900 --window-position=120,60
) else if exist "%CHROME%" (
  start "" "%CHROME%" --app="%URL%" --window-size=1440,900 --window-position=120,60
) else (
  start "" "%URL%"
)
exit /b
