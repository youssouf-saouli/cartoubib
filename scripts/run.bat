@echo off
REM Serves the site on http://localhost:8090. Author: Youssouf SAOULI
cd /d "%~dp0.."
where python >nul 2>nul || (echo Python 3 is required: https://www.python.org/downloads/ ^(tick "Add python.exe to PATH"^) & pause & exit /b 1)
python scripts\serve.py
pause
