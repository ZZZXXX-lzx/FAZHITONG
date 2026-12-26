@echo off
cd /d "%~dp0.."
python scripts\dev.py start
if errorlevel 1 pause
