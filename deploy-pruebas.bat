@echo off
REM Despliega al AMBIENTE DE PRUEBAS (C:\apps\QK-MUESTRAS-CC-PRUEBAS, puerto 4055).
REM Produccion no se toca. Para pasar a produccion usa deploy.bat.
call "%~dp0deploy.bat" pruebas
