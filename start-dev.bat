@echo off
setlocal EnableExtensions

rem Resolve project root regardless of current working directory
set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"

rem Ensure Node.js and Antigravity CLI are on PATH (inherited by child windows)
set "PATH=C:\Program Files\nodejs;%LOCALAPPDATA%\agy\bin;%PATH%"

echo ============================================================
echo   Idlewood - Local Dev Launcher
echo   Project: %ROOT%
echo ============================================================
echo.

rem 1. Start Vite dev server on port 5173 if not already running
call :check_port 5173
if errorlevel 1 (
    echo [1/2] Starting Vite dev server on port 5173...
    start "Idlewood - Vite Dev Server (5173)" /D "%ROOT%" cmd /k npm.cmd run dev
) else (
    echo [1/2] Vite dev server is already running on port 5173.
)

rem 2. Wait for Vite dev server to be ready, then open in default browser
echo [2/2] Waiting for http://localhost:5173 ...
call :wait_for_port 5173 15
if errorlevel 1 (
    echo [WARN] Timed out waiting for port 5173, opening browser anyway...
) else (
    echo [OK] Dev server is ready!
)

start "" "http://localhost:5173"
echo.
echo Launched http://localhost:5173 in your default browser.
endlocal
exit /b 0

:check_port
powershell -NoProfile -ExecutionPolicy Bypass -Command "try { $c = New-Object System.Net.Sockets.TcpClient('127.0.0.1', %~1); $c.Close(); exit 0 } catch { exit 1 }" >nul 2>&1
exit /b %ERRORLEVEL%

:wait_for_port
set /a "_tries=0"
set /a "_max=%~2"
:_wait_loop
call :check_port %~1
if not errorlevel 1 exit /b 0
set /a "_tries+=1"
if %_tries% GEQ %_max% exit /b 1
timeout /t 1 /nobreak >nul
goto :_wait_loop
