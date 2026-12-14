@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo No se encontro Node.js. Instala Node.js 22.5 o superior y vuelve a intentar.
  pause
  exit /b 1
)

node -e "const v=process.versions.node.split('.').map(Number);process.exit(v[0]<22||(v[0]===22&&v[1]<5)?1:0)"
if errorlevel 1 (
  echo Se requiere Node.js 22.5 o superior.
  pause
  exit /b 1
)

if not exist "node_modules\pg\package.json" (
  echo Instalando el driver PostgreSQL requerido para Supabase...
  call npm ci --omit=dev --no-audit --no-fund
  if errorlevel 1 (
    echo No se pudieron instalar las dependencias. Verifica tu conexion a Internet e intenta de nuevo.
    pause
    exit /b 1
  )
)

node start.js
set "APP_EXIT_CODE=%ERRORLEVEL%"
if not "%APP_EXIT_CODE%"=="0" echo AdoboSaas se cerro con un error. Revisa los mensajes anteriores.
pause
exit /b %APP_EXIT_CODE%
