@echo off
cd /d "%~dp0.."
python scripts\dev.py stop
if errorlevel 1 pause
