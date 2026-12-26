@echo off
cd /d "%~dp0.."
python scripts\dev.py build
if errorlevel 1 pause
