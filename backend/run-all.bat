@echo off
cd /d "%~dp0.."
python scripts\dev.py run
if errorlevel 1 pause
