@echo off
setlocal
cd /d "%~dp0"
node tools\try.mjs %*
if errorlevel 1 pause
