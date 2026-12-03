@echo off
chcp 65001 >nul
title Kizuna - Publishing an update
cd /d "%~dp0"
rem One-click release: bumps the version, builds the installer, uploads it to GitHub.
rem Everyone using Kizuna receives this version automatically.

set "PATH=%LOCALAPPDATA%\Microsoft\WinGet\Links;%PATH%"
where gh >nul 2>nul || ( echo  [!] GitHub CLI was not found. & pause & exit /b 1 )
where git >nul 2>nul || ( echo  [!] Git was not found. & pause & exit /b 1 )
if not exist build\node\node.exe ( echo  [!] build\node\node.exe is missing. Run Build-Installer.bat first. & pause & exit /b 1 )
gh auth status >nul 2>nul || ( echo  GitHub sign-in required, a browser will open... & gh auth login --hostname github.com --git-protocol https --web )

echo  [1/4] Bumping the version number...
for /f "delims=" %%v in ('build\node\node.exe scripts\bump.js') do set VER=%%v
echo        New version: %VER%

echo  [2/4] Pushing the code to GitHub...
git add -A
git commit -q -m "Kizuna v%VER%"
git tag v%VER%
git push -q origin HEAD --tags || ( echo  [!] Could not push the code. & pause & exit /b 1 )

echo  [3/4] Building and publishing the installer...
for /f "delims=" %%t in ('gh auth token') do set GH_TOKEN=%%t
set CSC_IDENTITY_AUTO_DISCOVERY=false
set "PATH=%~dp0build\node;%PATH%"
build\node\node.exe node_modules\electron-builder\cli.js --win nsis --x64 --publish always
if errorlevel 1 ( echo  [!] Publishing failed. & pause & exit /b 1 )
set GH_TOKEN=

echo  [4/4] Done!
echo.
echo  Kizuna v%VER% is live. Users will be updated automatically the next time they open it.
echo  https://github.com/tvman78/Kizuna/releases
pause
