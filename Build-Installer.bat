@echo off
chcp 65001 >nul
title Kizuna - Building the installer
cd /d "%~dp0"
rem Builds a local Windows installer in "dist" (does not publish anything).
set "NODE=build\node\node.exe"
if not exist "%NODE%" ( where node >nul 2>nul && set "NODE=node" )
if not exist "%NODE%" if not "%NODE%"=="node" ( echo Install Node.js first: https://nodejs.org & pause & exit /b )

echo  [1/2] Installing packages...
if not exist node_modules call npm install
if not exist build\icon.png echo  [i] For the logo icon, open the app once with Start.bat and close it.

echo  [2/2] Building the installer...
set CSC_IDENTITY_AUTO_DISCOVERY=false
"%NODE%" node_modules\electron-builder\cli.js --win nsis --x64 --publish never
echo.
echo  Done! The installer is in the "dist" folder.
explorer dist
pause
