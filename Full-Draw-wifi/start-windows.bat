@echo off
title Full Draw
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is needed. Get it from https://nodejs.org, then open this again.
  pause
  exit /b
)
node server.js
pause
