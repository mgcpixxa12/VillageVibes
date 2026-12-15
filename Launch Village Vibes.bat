@echo off
setlocal
cd /d "%~dp0"
title Village Vibes Local Server
where py >nul 2>&1
if not errorlevel 1 (
  py -3 "%~dp0serve.py"
  if not errorlevel 1 exit /b 0
)
where python >nul 2>&1
if not errorlevel 1 (
  python "%~dp0serve.py"
  if not errorlevel 1 exit /b 0
)
echo.
echo Unable to start Village Vibes. Check the error above.
echo If Python is missing, install Python 3 from https://www.python.org/downloads/
pause
