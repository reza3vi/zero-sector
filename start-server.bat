@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Install it from https://nodejs.org and run this file again.
  pause
  exit /b 1
)
rem The settings (rooms, rounds, ports, the observer's password...) are in the .env file: change them there and run this file again.
node assets\server.js
pause
