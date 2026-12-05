@echo off
rem Starts the Norwegian Vocabulary Trainer on this computer.
rem Double-click this file. Close the window to stop the site.
setlocal
cd /d "%~dp0"

where npm >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Install the LTS version from https://nodejs.org and then double-click this file again.
  pause
  exit /b 1
)

netstat -ano | findstr /R /C:":4173 .*LISTENING" >nul
if not errorlevel 1 (
  echo.
  echo The site seems to be running already, or another program is using port 4173.
  echo If you have another window of this site open, just open http://localhost:4173/ in your browser.
  echo Otherwise close the other window first, then double-click this file again.
  echo.
  pause
  exit /b 1
)

if not exist "node_modules\" (
  echo Installing the parts the site needs. This happens only the first time and can take a minute...
  call npm install
  if errorlevel 1 goto fail
)

echo Building the site...
call npm run build
if errorlevel 1 goto fail

set "OPEN_FLAG=--open"
if defined NO_BROWSER set "OPEN_FLAG="

echo.
echo The site is running at http://localhost:4173/
echo Keep this window open while you study. Close it to stop the site.
echo.
call npm run preview -- --port 4173 --strictPort %OPEN_FLAG%
if errorlevel 1 goto fail
exit /b 0

:fail
echo.
echo Something went wrong. The messages above say what. If the site is already running in another window, use that one.
pause
exit /b 1
