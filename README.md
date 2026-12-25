# DiskMap

**DiskMap** is an offline-first Windows desktop disk space analyzer and safe cache/temp cleaner built with React, Python (FastAPI), `pywebview`, and a Samarkand **Koshin** architectural UI in Uzbek.

- **Official Website**: [https://codewithakbar.github.io/diskmap-releases/](https://codewithakbar.github.io/diskmap-releases/)
- **Downloads**: [GitHub Releases](https://github.com/codewithakbar/diskmap/releases)

## Features

- **8-Pointed Girih Star Drive Gauge & Atlas/Adras Usage Bar**: Exact area-proportional drive usage visualization with low-space warnings (`≥85%` / `≥92%`).
- **Fast Disk Scanning**: Parallel directory walker in normal user mode, plus direct **NTFS MFT** high-speed scanning in Administrator mode.
- **2px Ganch-Chok Koshin Treemap**: Interactive squarified mosaic synchronized with a virtualized sortable folder list and breadcrumb navigation.
- **Large Files Explorer**: Search, extension category filtering, minimum-size filtering, and direct Windows Explorer reveal.
- **Safe Cache/Temp Cleanup (Peshtoq Arch Cards)**: Strictly limited to predefined cache/temp locations with mandatory confirmation dialog and post-cleanup report. Personal folders (`Documents`, `Desktop`, `Downloads`, installed apps, IDE databases) are never touched; `Gradle` caches and `Recycle Bin` are never auto-selected.
- **Native Windows 11 Experience**: Matched DWM titlebar colors (Light & Dark), System Tray (`^`) background operation, and SHA-256 verified auto-updates.

## Building from Source (Windows 10/11, 64-bit)

Requirements: **Python 3.13+**, **Node.js 20+**, and **Inno Setup 6**.

```powershell
# 1. Install Python dependencies
pip install -r backend/requirements.txt

# 2. Build offline React UI
cd frontend
npm ci
npm run build
cd ..

# 3. Build native Windows EXE
python -m PyInstaller --noconfirm --clean DiskMap.spec

# 4. Compile Windows Installer (Inno Setup 6)
ISCC.exe /DAppVersion=1.0.1 installer\DiskMap.iss
```

## Privacy Policy

DiskMap runs **locally and offline-first** on Windows. It **never** collects personal data, usernames, computer hostnames, file paths, folder names, or raw IP addresses.

When an internet connection is available, DiskMap optionally sends minimal, strictly anonymous aggregate telemetry (a random local UUID, app version, Windows version, language, and aggregate scan/cleanup counters) to improve stability and guide localization. Users can disable this at any time in `%LOCALAPPDATA%\DiskMap\telemetry.json` (`"enabled": false`). Checking `latest.json` on GitHub Releases is used only for software updates.

## Code Signing Policy

Free code signing provided by [SignPath.io](https://signpath.io/), certificate by [SignPath Foundation](https://signpath.org/).

- **Build Provenance**: Official signed release binaries (`DiskMap.exe` and `DiskMap-Setup-*.exe`) are built exclusively via GitHub Actions from public source code in this repository (`.github/workflows/release.yml`).
- **Roles**:
  - **Committers & Reviewers**: [@codewithakbar](https://github.com/codewithakbar) (Satipov Akbar)
  - **Approvers**: [@codewithakbar](https://github.com/codewithakbar) (Satipov Akbar)
- **Verification**: Every release includes SHA-256 checksums (`latest.json`) and is verified prior to auto-update installation.

## License

Released under the [MIT License](./LICENSE).
