@echo off
setlocal
title GARAM: ZERO HOUR - Tactical 5v5 FPS Launcher
color 0b

echo ========================================================
echo         GARAM: ZERO HOUR - ONE-CLICK LAUNCHER
echo ========================================================
echo.
cd /d "%~dp0"

echo [1/3] Checking Bun installation...
where bun >nul 2>nul
if errorlevel 1 (
    echo ERROR: Bun is not installed or is not available in PATH.
    echo Install Bun from https://bun.sh/
    pause
    exit /b 1
)

echo [2/3] Installing dependencies from the committed lockfile...
call bun install --frozen-lockfile
if errorlevel 1 (
    echo ERROR: Dependency installation failed. No game processes were started.
    pause
    exit /b 1
)

echo [3/3] Starting the authoritative server and web client...
start "GARAM Game Server (Port 2567)" /min cmd /c "bun run dev:server"
start "GARAM Web Client (Port 3000)" /min cmd /c "bun run dev:client"

echo Waiting for the development servers to initialize...
timeout /t 5 /nobreak >nul

echo Opening http://localhost:3000/ ...
start "" http://localhost:3000/

echo.
echo ========================================================
echo    GARAM launch commands were started.
echo    Check the server/client windows for runtime errors.
echo    Close this launcher to stop both processes.
echo ========================================================
pause
taskkill /fi "WINDOWTITLE eq GARAM Game Server*" /f /t >nul 2>&1
taskkill /fi "WINDOWTITLE eq GARAM Web Client*" /f /t >nul 2>&1
endlocal
