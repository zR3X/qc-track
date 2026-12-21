@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo [START] QC Track - Control de Calidad
echo.

if not exist "backend\.env" (
    echo [ERROR] No se encontro backend\.env
    pause
    exit /b 1
)

if not exist "frontend\dist\index.html" (
    echo [ERROR] No se encontro frontend\dist\index.html
    echo Copia la carpeta dist compilada desde tu PC local.
    pause
    exit /b 1
)

if not exist "backend\node_modules" (
    echo [MOD] Instalando dependencias backend...
    pushd backend
    call npm install --omit=dev
    if errorlevel 1 (
        popd
        echo [ERROR] npm install fallo
        pause
        exit /b 1
    )
    popd
)

REM IMPORTANTE: PM2_HOME debe ser del usuario que ejecuta (no el viejo "aplicativos").
REM Si queda apuntando a otro perfil aparece EPERM al abrir pm2.log.
set "SERVER_USER=%USERNAME%"
set "PM2=%APPDATA%\npm\pm2.cmd"
set "PM2_HOME=%USERPROFILE%\.pm2"

if not exist "%PM2%" (
    echo [MOD] Instalando PM2 para %SERVER_USER%...
    call npm install -g pm2
)

if not exist "%PM2%" (
    echo [ERROR] No se encontro "%PM2%"
    echo         Abre CMD como %SERVER_USER% y ejecuta: npm install -g pm2
    pause
    exit /b 1
)

echo [PM2] Usuario:     %SERVER_USER%
echo [PM2] PM2_HOME:    %PM2_HOME%
echo [PM2] Ejecutable:  %PM2%
echo [PM2] Iniciando servidor en puerto 4005...
echo.

pushd backend
set NODE_ENV=production

call "%PM2%" describe qk-track >nul 2>&1
if errorlevel 1 (
    call "%PM2%" start server.js --name qk-track
) else (
    call "%PM2%" restart qk-track
)
if errorlevel 1 (
    popd
    echo.
    echo [ERROR] PM2 no pudo iniciar qk-track.
    echo         Revisa que PM2_HOME no sea C:\Users\aplicativos\.pm2
    echo         Logs:
    call "%PM2%" logs qk-track --lines 40 --nostream
    pause
    exit /b 1
)

call "%PM2%" list
popd

echo.
echo [OK] Servidor corriendo en: http://10.55.1.160:4005
echo [INFO] Para detener: DETENER-SERVIDOR.bat
echo.
pause
