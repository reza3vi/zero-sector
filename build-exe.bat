@echo off
rem Makes the whole game as one file that runs with nothing installed (see exe-server.go):
rem   dist\ZeroSector.exe      for Windows
rem   dist\ZeroSector-linux    for Linux (64-bit Intel/AMD); there, run:  chmod +x ZeroSector-linux  then  ./ZeroSector-linux
rem Run this again after any change to the game or to .env: each file holds the game and the settings as they were when it was built.
setlocal
cd /d "%~dp0"
where go >nul 2>nul
if errorlevel 1 (
  echo Go is not installed. Install it from https://go.dev/dl and run this file again.
  pause
  exit /b 1
)
if not exist dist mkdir dist
go build -trimpath -ldflags "-s -w" -o dist\ZeroSector.exe .
if errorlevel 1 goto failed
set GOOS=linux
set GOARCH=amd64
set CGO_ENABLED=0
go build -trimpath -ldflags "-s -w" -o dist\ZeroSector-linux .
if errorlevel 1 goto failed
echo.
echo   Done: dist\ZeroSector.exe (Windows) and dist\ZeroSector-linux (Linux)  -  each one file is the whole game.
echo.
pause
exit /b 0

:failed
echo.
echo The files were NOT made: see the message above.
pause
exit /b 1
