@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul || (echo 没有找到 Node.js。请先到 https://nodejs.org 安装 LTS 版，再双击本文件。 & pause & exit /b 1)
node tools\setup.mjs
pause
