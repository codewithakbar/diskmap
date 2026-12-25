"""
Strictly anonymous, opt-out-capable aggregate product telemetry for DiskMap.

NEVER collects personal data, usernames, hostnames, file paths, folder names,
or IP addresses. Generates a random UUIDv4 stored locally in
%LOCALAPPDATA%\\DiskMap\\telemetry.json and silently no-ops when offline or disabled.
"""

from __future__ import annotations

import json
import locale as py_locale
import os
import platform
import sys
import threading
import time
import urllib.request
import uuid
from pathlib import Path

import admin
from version import APP_VERSION

COLLECT_URL = "https://diskmap.vercel.app/api/collect"
HEARTBEAT_INTERVAL_SEC = 180  # 3 minutes -> accurate real-time online PC count

_lock = threading.Lock()
_started = False
_theme = "system"
_last_tracked_scan_sig: tuple | None = None


def _config_path() -> Path:
    base = os.environ.get("LOCALAPPDATA") or os.path.expanduser("~")
    return Path(base) / "DiskMap" / "telemetry.json"


def _load_config() -> dict:
    path = _config_path()
    try:
        if path.exists():
            data = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(data, dict) and isinstance(data.get("install_id"), str) and data["install_id"]:
                return {
                    "install_id": data["install_id"],
                    "enabled": bool(data.get("enabled", True)),
                }
    except Exception:  # noqa: BLE001
        pass

    cfg = {"install_id": uuid.uuid4().hex, "enabled": True}
    _save_config(cfg)
    return cfg


def _save_config(cfg: dict) -> None:
    path = _config_path()
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(cfg, indent=2), encoding="utf-8")
    except Exception:  # noqa: BLE001
        pass


def _detect_windows_label() -> str:
    if sys.platform != "win32":
        return platform.system() or "Unknown"
    try:
        v = sys.getwindowsversion()
        if v.major == 10 and v.build >= 22000:
            return "Windows 11"
        if v.major == 10:
            return "Windows 10"
        return f"Windows {v.major}.{v.minor}"
    except Exception:  # noqa: BLE001
        return "Windows"


def _detect_locale() -> str:
    try:
        lang = py_locale.getlocale()[0] or ""
        if not lang and sys.platform == "win32":
            import ctypes

            buf = ctypes.create_unicode_buffer(85)
            if ctypes.windll.kernel32.GetUserDefaultLocaleName(buf, 85):
                lang = buf.value
        return (lang.split("-")[0].split("_")[0] or "unknown").lower()[:12]
    except Exception:  # noqa: BLE001
        return "unknown"


def _drive_bucket(size_bytes: int) -> str:
    gb = size_bytes / (1024**3)
    if gb < 160:
        return "<160 GB"
    if gb < 320:
        return "256 GB"
    if gb < 640:
        return "512 GB"
    if gb < 1200:
        return "1 TB"
    return "2 TB+"


def get_settings() -> dict:
    cfg = _load_config()
    return {"enabled": cfg["enabled"]}


def update_settings(*, enabled: bool | None = None, theme: str | None = None) -> dict:
    global _theme
    cfg = _load_config()
    if enabled is not None:
        cfg["enabled"] = bool(enabled)
        _save_config(cfg)
    if theme in ("system", "light", "dark"):
        _theme = theme
    return {"enabled": cfg["enabled"], "theme": _theme}


def _send_async(event_type: str, meta: dict | None = None) -> None:
    cfg = _load_config()
    if not cfg.get("enabled", True):
        return

    payload = {
        "kind": "app",
        "install_id": cfg["install_id"],
        "event_type": event_type,
        "app_version": APP_VERSION,
        "os_version": _detect_windows_label(),
        "os_arch": platform.machine() or "x64",
        "locale": _detect_locale(),
        "theme": _theme,
        "is_admin": admin.is_admin(),
        "meta": meta or {},
    }

    def _worker() -> None:
        try:
            data = json.dumps(payload).encode("utf-8")
            req = urllib.request.Request(
                COLLECT_URL,
                data=data,
                headers={
                    "Content-Type": "application/json",
                    "User-Agent": f"DiskMap/{APP_VERSION}",
                },
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=4.5):
                pass
        except Exception:  # noqa: BLE001
            # Offline-first: never disturb the user on network errors
            pass

    threading.Thread(target=_worker, daemon=True).start()


def start_session() -> None:
    global _started
    with _lock:
        if _started:
            return
        _started = True

    _send_async("app_open")

    def _heartbeat_loop() -> None:
        while True:
            time.sleep(HEARTBEAT_INTERVAL_SEC)
            _send_async("heartbeat")

    threading.Thread(target=_heartbeat_loop, daemon=True).start()


def track_scan_if_new(result: dict | None) -> None:
    global _last_tracked_scan_sig
    if not result:
        return
    sig = (result.get("size"), result.get("file_count"), result.get("elapsed"), result.get("method"))
    with _lock:
        if sig == _last_tracked_scan_sig:
            return
        _last_tracked_scan_sig = sig
    _send_async(
        "scan_completed",
        {
            "scan_method": str(result.get("method") or "unknown"),
            "scan_seconds": float(result.get("elapsed") or 0),
            "drive_bucket": _drive_bucket(int(result.get("size") or 0)),
        },
    )


def track_cleanup(freed_bytes: int, target_ids: list[str]) -> None:
    _send_async(
        "cleanup_completed",
        {
            "freed_bytes": max(0, int(freed_bytes)),
            "clean_targets": [str(t) for t in target_ids[:16]],
        },
    )
