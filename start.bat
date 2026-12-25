@echo off
setlocal
cd /d "%~dp0"

if exist "dist\DiskMap\DiskMap.exe" (
  start "" "dist\DiskMap\DiskMap.exe"
  exit /b 0
)

python -m pip install -r backend\requirements.txt >nul
python desktop.py
