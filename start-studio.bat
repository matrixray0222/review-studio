@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"

if "%PORT%"=="" set "PORT=4310"
set "URL=http://127.0.0.1:%PORT%"

:: Check if Review Studio is already running
node -e "fetch('%URL%/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" >nul 2>&1
if !ERRORLEVEL!==0 (
  echo [Review Studio] Already running, opening %URL% ...
  start "" "%URL%"
  exit /b 0
)

echo [Review Studio] Starting background server at %URL% ...
start "Review Studio Server (%PORT%)" /min cmd /c "set PORT=%PORT% && node "%~dp0server.js" >> "%~dp0studio.log" 2>&1"

:: Wait up to 6 seconds for server to become ready
for /L %%i in (1,1,12) do (
  node -e "fetch('%URL%/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" >nul 2>&1
  if !ERRORLEVEL!==0 goto :ready
  timeout /t 1 /nobreak >nul
)

:ready
start "" "%URL%"
exit /b 0
