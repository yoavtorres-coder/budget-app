@echo off
rem Opens the budget app locally: http://localhost:5173
cd /d "%~dp0"
start "" http://localhost:5173
python -m http.server 5173
