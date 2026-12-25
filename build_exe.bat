@echo off
setlocal
cd /d "%~dp0"

echo DiskMap EXE yig'ilmoqda...

if not exist "frontend\dist\index.html" (
  pushd frontend
  call npm install
  call npm run build
  popd
)

python -m pip install -r backend\requirements.txt
python -m PyInstaller --noconfirm --clean DiskMap.spec

echo.
echo Tayyor: dist\DiskMap\DiskMap.exe
