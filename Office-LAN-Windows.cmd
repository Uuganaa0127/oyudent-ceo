@echo off
setlocal EnableExtensions DisableDelayedExpansion
title Oyudent CEO - Office LAN
pushd "%~dp0" || exit /b 1
set "PYTHON="
py -3 -I -c "import sys, sqlite3, ssl; sys.exit(sys.version_info < (3,9))" >nul 2>&1
if not errorlevel 1 set "PYTHON=py -3"
if defined PYTHON goto launch
python -I -c "import sys, sqlite3, ssl; sys.exit(sys.version_info < (3,9))" >nul 2>&1
if not errorlevel 1 set "PYTHON=python"
if defined PYTHON goto launch
python3 -I -c "import sys, sqlite3, ssl; sys.exit(sys.version_info < (3,9))" >nul 2>&1
if not errorlevel 1 set "PYTHON=python3"
if defined PYTHON goto launch
echo Python 3.9+ with SQLite and SSL is required. Install Python 3 from python.org, then try again.
popd
pause
exit /b 1
:launch
echo Office LAN testing opens port 8732 on all interfaces. Use a trusted private network.
echo HTTP exposes passwords and receipts in transit. For real use, configure HTTPS per START-HERE.md.
choice /C YN /M "Start the HTTP test server?"
if not "%ERRORLEVEL%"=="1" (
  popd
  exit /b 0
)
%PYTHON% -I server.py --lan --open
set "RESULT=%ERRORLEVEL%"
popd
if not "%RESULT%"=="0" pause
exit /b %RESULT%
