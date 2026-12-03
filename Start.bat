@echo off
chcp 65001 >nul
title Kizuna
cd /d "%~dp0"
rem Opens Kizuna in development mode (installs the dependencies on first run).
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  [!] Node.js was not found.
  echo      Download and install the LTS version from https://nodejs.org,
  echo      then run this file again.
  echo.
  start "" https://nodejs.org/
  pause
  exit /b
)
if not exist node_modules (
  echo  First-time setup, this can take a few minutes...
  call npm install
)
call npm start
