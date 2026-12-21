@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo [STOP] Deteniendo QC Track...
echo.

set "SERVER_USER=%USERNAME%"
set "PM2=%APPDATA%\npm\pm2.cmd"
set "PM2_HOME=%USERPROFILE%\.pm2"

if not exist "%PM2%" (
    echo [ERROR] No se encontro PM2 en "%PM2%"
    pause
    exit /b 1
)

echo [PM2] Usuario:  %SERVER_USER%
echo [PM2] PM2_HOME: %PM2_HOME%
call "%PM2%" stop qk-track
call "%PM2%" delete qk-track

echo.
echo [OK] Servidor detenido.
echo.
pause
