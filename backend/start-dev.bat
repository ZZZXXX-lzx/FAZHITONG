@echo off
cd /d "%~dp0.."
python scripts\dev.py start --web
if errorlevel 1 pause
