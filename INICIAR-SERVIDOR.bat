@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo [START] QC Track - Control de Calidad
echo.

REM Verificar .env
if not exist "backend\.env" (
    echo [ERROR] No se encontro backend\.env
    echo Crea el archivo con DB_HOST, DB_USER, DB_PASSWORD, DB_NAME, PORT=4005, JWT_SECRET, NODE_ENV=production
    pause
    exit /b 1
)

REM Verificar dist
if not exist "frontend\dist\index.html" (
    echo [ERROR] No se encontro frontend\dist\index.html
    echo Copia la carpeta dist compilada desde tu PC local.
    pause
    exit /b 1
)

REM Instalar dependencias backend si faltan
if not exist "backend\node_modules" (
    echo [MOD] Instalando dependencias backend...
    cd backend
    call npm install --omit=dev
    cd ..
)

REM Instalar PM2 si no existe
where pm2 >nul 2>&1
if errorlevel 1 (
    echo [MOD] Instalando PM2 globalmente...
    call npm install -g pm2
)

set PM2=%APPDATA%\npm\pm2.cmd

REM Iniciar o reiniciar con PM2
echo [PM2] Iniciando servidor en puerto 4005...
cd backend
set NODE_ENV=production
set PM2_HOME=C:\Users\aplicativos\.pm2
call "%PM2%" describe qk-track >nul 2>&1
if errorlevel 1 (
    call "%PM2%" start server.js --name qk-track
) else (
    call "%PM2%" restart qk-track
)
cd ..

echo.
echo [OK] Servidor corriendo en: http://10.55.1.3:4005
echo [OK] Puedes cerrar esta ventana.
echo [INFO] Para detener: DETENER-SERVIDOR.bat
echo.
pause
