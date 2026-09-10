@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo [STOP] Deteniendo QC Track...
echo.

set PM2=%APPDATA%\npm\pm2.cmd
call "%PM2%" stop qk-track
call "%PM2%" delete qk-track

echo.
echo [OK] Servidor detenido.
echo.
pause
