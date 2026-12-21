@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo [UPDATE] Actualizando QC Track...
echo.
echo Los archivos ya deben estar copiados ^(deploy.bat desde tu PC^).
echo Se reiniciara PM2 ahora.
echo.
pause

REM Mismo usuario que ejecuta el .bat (evitar EPERM en C:\Users\aplicativos\.pm2)
set "SERVER_USER=%USERNAME%"
set "PM2=%APPDATA%\npm\pm2.cmd"
set "PM2_HOME=%USERPROFILE%\.pm2"

if not exist "%PM2%" (
    echo [ERROR] No se encontro PM2 en "%PM2%"
    echo         Ejecuta primero INICIAR-SERVIDOR.bat como %SERVER_USER%
    pause
    exit /b 1
)

echo [PM2] Usuario:  %SERVER_USER%
echo [PM2] PM2_HOME: %PM2_HOME%
echo [PM2] Reiniciando...
echo.

pushd backend
set NODE_ENV=production

call "%PM2%" describe qk-track >nul 2>&1
if errorlevel 1 (
    echo [PM2] qk-track no existia; iniciando...
    call "%PM2%" start server.js --name qk-track
) else (
    call "%PM2%" restart qk-track
)
if errorlevel 1 (
    popd
    echo.
    echo [ERROR] No se pudo reiniciar.
    call "%PM2%" logs qk-track --lines 40 --nostream
    pause
    exit /b 1
)

call "%PM2%" list
popd

echo.
echo [OK] Actualizado en: http://10.55.1.160:4005
echo.
pause
