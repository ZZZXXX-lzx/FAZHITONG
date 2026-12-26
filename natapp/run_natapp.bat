@echo off
setlocal
if not defined NATAPP_AUTHTOKEN (
    echo Set NATAPP_AUTHTOKEN in this terminal before starting NATAPP.
    exit /b 1
)
set NATAPP_AUTHTOKEN | findstr /R /X "NATAPP_AUTHTOKEN=[a-zA-Z0-9][a-zA-Z0-9]*" >nul
if errorlevel 1 (
    echo Invalid NATAPP_AUTHTOKEN.
    exit /b 1
)
"%~dp0natapp.exe" -authtoken="%NATAPP_AUTHTOKEN%"
