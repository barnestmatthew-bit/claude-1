@echo off
title Couch Clash
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Couch Clash needs Node.js. Opening the download page...
  echo  Install the "LTS" version, then double-click this file again.
  start https://nodejs.org/en/download
  pause
  exit /b
)
if not exist node_modules\peer (
  echo Installing, one moment...
  call npm install --omit=dev
)
start "" /min cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:3000/tv.html"
node server.js
pause
