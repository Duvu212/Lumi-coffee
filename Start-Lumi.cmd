@echo off
set "LUMI_DATA_DIR="
set "LUMI_PORT=3400"
cd /d "%~dp0"
node -e "process.exit(Number(process.versions.node.split('.')[0])>=24?0:1)"
if errorlevel 1 (
 echo Can cai Node.js 24 tro len. https://nodejs.org/
 pause
 exit /b 1
)
start "" /b cmd /c "timeout /t 2 /nobreak >nul & start http://127.0.0.1:3400"
node server.mjs
pause
