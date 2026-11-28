@echo off
setlocal
cd /d "%~dp0"

set "NODE_EXE=node"
where node >nul 2>nul
if errorlevel 1 (
  if exist "C:\Program Files\nodejs\node.exe" (
    set "NODE_EXE=C:\Program Files\nodejs\node.exe"
  ) else (
    echo [Niti] Node.js not found. Install Node.js 20+ and add it to PATH. 1>&2
    exit /b 1
  )
)

"%NODE_EXE%" server\index.cjs --public >> "%TEMP%\niti-server.out.log" 2>> "%TEMP%\niti-server.err.log"
endlocal
