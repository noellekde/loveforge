@echo off
cd /d "%~dp0"
start "" http://localhost:8080/admin.html
node serve.js
pause
