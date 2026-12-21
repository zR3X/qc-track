@echo off
chcp 65001 >nul
REM ============================================================
REM  QC Track - Script de deployment al servidor 10.55.1.160
REM  Compila frontend y copia frontend/dist + backend
REM    deploy.bat           -> PRODUCCION (C:\apps\QK-MUESTRAS-CC, puerto 4005)
REM    deploy.bat pruebas   -> PRUEBAS    (C:\apps\QK-MUESTRAS-CC-PRUEBAS, puerto 4055)
REM  Para pruebas usa deploy-pruebas.bat
REM ============================================================

setlocal
cd /d "%~dp0"

set SERVER=10.55.1.160
set PROD_DEST=\\%SERVER%\C$\apps\QK-MUESTRAS-CC
set DEPLOY_USER=aemea_opsd280
REM Si la cuenta es local del servidor: 10.55.1.160\usuario
REM Si es de dominio, deja solo el usuario (sin prefijo del servidor).
REM La contrasena NO va aqui: se lee de deploy.local.bat (en .gitignore).
REM   Contenido de deploy.local.bat:  set DEPLOY_PASS=tu_contrasena
REM Si no existe, se pide al correr el deploy.
set DEPLOY_PASS=
if exist "%~dp0deploy.local.bat" call "%~dp0deploy.local.bat"
if not defined DEPLOY_PASS set /p "DEPLOY_PASS=Contrasena de %DEPLOY_USER% en %SERVER%: "

if /i "%~1"=="pruebas" (
    set MODE=pruebas
    set DEST=\\%SERVER%\C$\apps\QK-MUESTRAS-CC-PRUEBAS
    set APP_PORT=4055
    set MODE_LABEL=AMBIENTE DE PRUEBAS
) else (
    set MODE=produccion
    set DEST=%PROD_DEST%
    set APP_PORT=4005
    set MODE_LABEL=PRODUCCION
)

echo.
echo  Desplegando QC Track a %SERVER%  [%MODE_LABEL%]
echo  Destino: %DEST%
echo  URL:     http://%SERVER%:%APP_PORT%
echo.

REM Cortar TODAS las sesiones previas a este servidor (evita error 1219
REM "conexiones multiples... usando mas de un nombre de usuario").
echo Limpiando conexiones previas a %SERVER%...
net use \\%SERVER%\IPC$ /delete /y >nul 2>&1
net use \\%SERVER%\C$ /delete /y >nul 2>&1
for /f "tokens=1,2,3" %%A in ('net use 2^>nul ^| findstr /i /c:"\\%SERVER%"') do (
    echo %%B | findstr /b /c:"\\" >nul
    if not errorlevel 1 (
        net use "%%B" /delete /y >nul 2>&1
    ) else (
        if not "%%C"=="" net use "%%C" /delete /y >nul 2>&1
        if not "%%B"=="" net use "%%B" /delete /y >nul 2>&1
    )
)
net use \\%SERVER%\IPC$ /delete /y >nul 2>&1
net use \\%SERVER%\C$ /delete /y >nul 2>&1
cmdkey /delete:%SERVER% >nul 2>&1
cmdkey /delete:Domain:target=%SERVER% >nul 2>&1

echo Conectando como %DEPLOY_USER% ...
REM Primero como usuario de dominio / UPN; si falla, como cuenta local del servidor.
net use \\%SERVER%\C$ /user:%DEPLOY_USER% "%DEPLOY_PASS%"
if errorlevel 1 (
    echo   Reintentando como cuenta local %SERVER%\%DEPLOY_USER% ...
    net use \\%SERVER%\C$ /user:%SERVER%\%DEPLOY_USER% "%DEPLOY_PASS%"
)
if errorlevel 1 (
    echo.
    echo ERROR: no se pudo conectar a \\%SERVER%\C$
    echo        Usuario probado: %DEPLOY_USER%  y  %SERVER%\%DEPLOY_USER%
    echo        Error 86 = contrasena incorrecta. Revisa DEPLOY_PASS en deploy.local.bat
    echo        ^(si la clave termina en puntos, anadelos en DEPLOY_PASS^).
    echo        Si sigue el error 1219:  net use * /delete /y
    pause
    exit /b 1
)
echo Acceso OK a \\%SERVER%\C$
echo.

REM Compilar frontend (Vite genera frontend\dist)
echo Compilando frontend...
if not exist "frontend\node_modules" (
    echo   Instalando dependencias del frontend...
    pushd frontend
    call npm install
    if errorlevel 1 (
        popd
        echo ERROR al instalar dependencias del frontend
        pause
        exit /b 1
    )
    popd
)
pushd frontend
call npm run build
if errorlevel 1 (
    popd
    echo ERROR al compilar el frontend
    pause
    exit /b 1
)
popd
if not exist "frontend\dist\index.html" (
    echo ERROR: no se genero frontend\dist\index.html
    pause
    exit /b 1
)

REM Crear estructura de carpetas
echo.
echo Creando carpetas...
if not exist "%DEST%\frontend\dist" mkdir "%DEST%\frontend\dist"
if not exist "%DEST%\backend\routes" mkdir "%DEST%\backend\routes"
if not exist "%DEST%\backend\middleware" mkdir "%DEST%\backend\middleware"
if not exist "%DEST%\backend\lib" mkdir "%DEST%\backend\lib"
if "%MODE%"=="pruebas" if not exist "%DEST%\backend\scripts" mkdir "%DEST%\backend\scripts"

REM Copiar frontend/dist
echo.
echo Copiando frontend/dist...
xcopy "frontend\dist\*" "%DEST%\frontend\dist\" /E /I /Y /Q
if errorlevel 1 (
    echo ERROR al copiar frontend
    pause
    exit /b 1
)

REM Copiar backend (sin node_modules ni .env de desarrollo)
echo Copiando backend...
xcopy "backend\routes\*" "%DEST%\backend\routes\" /E /I /Y /Q
xcopy "backend\middleware\*" "%DEST%\backend\middleware\" /E /I /Y /Q
if exist "backend\lib" xcopy "backend\lib\*" "%DEST%\backend\lib\" /E /I /Y /Q
for %%F in (server.js db.js package.json package-lock.json) do (
    if exist "backend\%%F" copy "backend\%%F" "%DEST%\backend\%%F" /Y >nul
)
if "%MODE%"=="pruebas" (
    xcopy "backend\scripts\*" "%DEST%\backend\scripts\" /E /I /Y /Q
    copy "backend\ecosystem.pruebas.config.js" "%DEST%\backend\ecosystem.pruebas.config.js" /Y >nul
)

REM Pruebas usa las mismas credenciales de MySQL que produccion (el puerto y la base
REM los fija ecosystem.pruebas.config.js). Se copia el .env real solo la primera vez.
if "%MODE%"=="pruebas" if not exist "%DEST%\backend\.env" if exist "%PROD_DEST%\backend\.env" (
    copy "%PROD_DEST%\backend\.env" "%DEST%\backend\.env" /Y >nul
    echo Se copio backend\.env de produccion al ambiente de pruebas.
)

REM No sobreescribir .env del servidor. Solo copiar si no existe.
if not exist "%DEST%\backend\.env" (
    echo ADVERTENCIA: no hay backend\.env en el servidor.
    if exist "backend\.env.example" (
        copy "backend\.env.example" "%DEST%\backend\.env" /Y >nul
        echo            Se copio .env.example como plantilla. Revisa PORT=4005 y NODE_ENV=production.
    )
) else (
    echo Conservando backend\.env del servidor ^(no se sobreescribe^).
)

if "%MODE%"=="pruebas" goto copy_test_scripts

REM Copiar scripts de servidor
echo Copiando INICIAR-SERVIDOR.bat, DETENER-SERVIDOR.bat y ACTUALIZAR.bat...
copy "INICIAR-SERVIDOR.bat" "%DEST%\INICIAR-SERVIDOR.bat" /Y >nul
copy "DETENER-SERVIDOR.bat" "%DEST%\DETENER-SERVIDOR.bat" /Y >nul
copy "ACTUALIZAR.bat" "%DEST%\ACTUALIZAR.bat" /Y >nul

echo.
echo ============================================================
echo  DEPLOYMENT A PRODUCCION COMPLETADO
echo.
echo  Accede en: http://%SERVER%:4005
echo.
echo  En el servidor ^(como aemea_opsd280 o el usuario de PM2^):
echo    C:\apps\QK-MUESTRAS-CC\ACTUALIZAR.bat
echo  Si PM2 no existe aun:  C:\apps\QK-MUESTRAS-CC\INICIAR-SERVIDOR.bat
echo ============================================================
echo.
echo  Esta ventana se cerrara sola en 1 segundos...
timeout /t 1 >nul
endlocal
exit /b 0

:copy_test_scripts
echo Copiando INICIAR-PRUEBAS.bat...
copy "INICIAR-PRUEBAS.bat" "%DEST%\INICIAR-PRUEBAS.bat" /Y >nul

echo.
echo ============================================================
echo  DEPLOYMENT A PRUEBAS COMPLETADO
echo.
echo  Accede en: http://%SERVER%:4055
echo.
echo  En el servidor ejecuta (aplica el backend nuevo):
echo    C:\apps\QK-MUESTRAS-CC-PRUEBAS\INICIAR-PRUEBAS.bat
echo ============================================================
echo.
echo  Esta ventana se cerrara sola en 1 segundos...
timeout /t 1 >nul
endlocal
exit /b 0
