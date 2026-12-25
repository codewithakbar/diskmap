# Security Policy

## Supported Versions

Only the latest release of **DiskMap** is actively supported with security updates.

## Safe Cleanup Guarantees

DiskMap enforces strict server-side allow-listing in `backend/cleaner.py`:

- Only predefined cache and temporary directories may be cleaned.
- User personal directories (`Documents`, `Desktop`, `Downloads`), installed applications, and IDE chat/settings databases are never included in cleanup targets.
- Caution targets (`Gradle` caches, `Recycle Bin`, `thumbcache_*.db`) are never auto-selected.
- Auto-updates strictly allow HTTPS downloads from `github.com` / `githubusercontent.com` and verify the exact SHA-256 checksum before executing the installer.

## Reporting a Vulnerability

If you discover a security issue in DiskMap, please report it responsibly via GitHub Security Advisories or email `satipovakbar@gmail.com`. Please include steps to reproduce so we can investigate and issue a fix promptly.
