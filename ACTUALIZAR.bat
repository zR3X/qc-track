@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo [UPDATE] Actualizando QC Track...
echo.
echo Copia los archivos nuevos antes de continuar:
echo   - backend\ (todos los .js y routes\)
echo   - frontend\dist\ (compilado desde tu PC)
echo.
pause

set PM2=%APPDATA%\npm\pm2.cmd

echo [PM2] Reiniciando servidor...
set NODE_ENV=production
set PM2_HOME=C:\Users\aplicativos\.pm2
cd backend
call "%PM2%" restart qk-track
cd ..

echo.
echo [OK] Actualizado y reiniciado en: http://10.55.1.3:4005
echo.
pause
