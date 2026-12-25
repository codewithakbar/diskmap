"""Safe offline-first auto-updater backed by GitHub Releases (with SHA-256 verification)."""

from __future__ import annotations

import hashlib
import json
import os
import re
import subprocess
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Callable

from scanner import format_bytes
from version import (
    APP_VERSION,
    LATEST_MANIFEST_URL,
    RELEASES_API_URL,
    RELEASES_PAGE_URL,
)

USER_AGENT = f"DiskMap/{APP_VERSION} (Windows)"
ALLOWED_HOSTS = (
    "github.com",
    "objects.githubusercontent.com",
    "release-assets.githubusercontent.com",
    "github-releases.githubusercontent.com",
)

_lock = threading.Lock()
_shutdown_callback: Callable[[], None] | None = None
_last_check_ts = 0.0
_last_check_result: dict | None = None

_state: dict = {
    "phase": "idle",  # idle | checking | downloading | verifying | ready | installing | error
    "pct": 0,
    "downloaded": 0,
    "total": 0,
    "downloaded_label": "0 B",
    "total_label": "0 B",
    "ready_path": None,
    "ready_version": None,
    "error": None,
    "info": None,
}


def set_shutdown_callback(cb: Callable[[], None]) -> None:
    global _shutdown_callback
    _shutdown_callback = cb


def parse_version(raw: str) -> tuple[int, ...]:
    cleaned = raw.strip().lstrip("vV")
    nums = re.findall(r"\d+", cleaned)
    if not nums:
        return (0,)
    parts = [int(n) for n in nums[:4]]
    while len(parts) < 3:
        parts.append(0)
    return tuple(parts)


def is_newer(remote: str, current: str = APP_VERSION) -> bool:
    return parse_version(remote) > parse_version(current)


def _is_trusted_url(url: str) -> bool:
    try:
        parsed = urllib.parse.urlparse(url)
        if parsed.scheme != "https":
            return False
        host = (parsed.hostname or "").lower()
        return any(host == h or host.endswith(f".{h}") for h in ALLOWED_HOSTS)
    except Exception:
        return False


def _fetch_json(url: str, timeout: float = 8.0) -> dict:
    req = urllib.request.Request(
        url,
        headers={"User-Agent": USER_AGENT, "Accept": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _fetch_latest_manifest() -> dict:
    # 1. Preferred: direct latest.json asset (no GitHub REST API rate-limit)
    try:
        data = _fetch_json(LATEST_MANIFEST_URL, timeout=8.0)
        version = str(data.get("version") or "").strip().lstrip("vV")
        url = str(data.get("url") or "").strip()
        if version and url:
            return {
                "version": version,
                "url": url,
                "sha256": str(data.get("sha256") or "").strip().lower(),
                "size": int(data.get("size") or 0),
                "notes": str(data.get("notes") or "").strip(),
                "published_at": str(data.get("published_at") or "").strip(),
                "page_url": RELEASES_PAGE_URL,
            }
    except urllib.error.HTTPError as exc:
        if exc.code != 404:
            raise
    except urllib.error.URLError:
        raise

    # 2. Fallback: GitHub Releases API
    rel = _fetch_json(RELEASES_API_URL, timeout=8.0)
    version = str(rel.get("tag_name") or "").strip().lstrip("vV")
    installer_asset = None
    for asset in rel.get("assets") or []:
        name = str(asset.get("name") or "").lower()
        if name.endswith(".exe"):
            installer_asset = asset
            break
    if not version or not installer_asset:
        raise ValueError("Reliz ichida Windows o‘rnatuvchi (.exe) topilmadi")
    return {
        "version": version,
        "url": str(installer_asset.get("browser_download_url") or ""),
        "sha256": "",
        "size": int(installer_asset.get("size") or 0),
        "notes": str(rel.get("body") or "").strip(),
        "published_at": str(rel.get("published_at") or "")[:10],
        "page_url": str(rel.get("html_url") or RELEASES_PAGE_URL),
    }


def check_for_update(force: bool = False) -> dict:
    global _last_check_ts, _last_check_result

    now = time.time()
    with _lock:
        if not force and _last_check_result is not None and (now - _last_check_ts) < 900:
            return dict(_last_check_result)

    try:
        manifest = _fetch_latest_manifest()
        if not _is_trusted_url(manifest["url"]):
            raise ValueError("Yangilanish havolasi ishonchli manzilda emas")
        available = is_newer(manifest["version"], APP_VERSION)
        size = int(manifest.get("size") or 0)
        result = {
            "ok": True,
            "current_version": APP_VERSION,
            "latest_version": manifest["version"],
            "update_available": available,
            "notes": manifest.get("notes") or "",
            "download_url": manifest["url"],
            "sha256": manifest.get("sha256") or "",
            "size": size,
            "size_label": format_bytes(size) if size > 0 else "",
            "published_at": manifest.get("published_at") or "",
            "page_url": manifest.get("page_url") or RELEASES_PAGE_URL,
            "offline": False,
            "error": None,
        }
    except (urllib.error.URLError, TimeoutError, OSError):
        result = {
            "ok": False,
            "current_version": APP_VERSION,
            "latest_version": APP_VERSION,
            "update_available": False,
            "notes": "",
            "download_url": "",
            "sha256": "",
            "size": 0,
            "size_label": "",
            "published_at": "",
            "page_url": RELEASES_PAGE_URL,
            "offline": True,
            "error": "Internet aloqasi yo‘q — DiskMap oflayn ishlashda davom etadi.",
        }
    except Exception as exc:  # noqa: BLE001
        result = {
            "ok": False,
            "current_version": APP_VERSION,
            "latest_version": APP_VERSION,
            "update_available": False,
            "notes": "",
            "download_url": "",
            "sha256": "",
            "size": 0,
            "size_label": "",
            "published_at": "",
            "page_url": RELEASES_PAGE_URL,
            "offline": False,
            "error": f"Yangilanishni tekshirib bo‘lmadi: {exc}",
        }

    with _lock:
        _last_check_ts = now
        _last_check_result = result
        _state["info"] = result
    return dict(result)


def get_status() -> dict:
    with _lock:
        return dict(_state)


def _download_worker(info: dict) -> None:
    url = info["download_url"]
    version = info["latest_version"]
    expected_sha = (info.get("sha256") or "").strip().lower()
    expected_size = int(info.get("size") or 0)

    update_dir = os.path.join(tempfile.gettempdir(), "DiskMapUpdate")
    os.makedirs(update_dir, exist_ok=True)
    safe_ver = re.sub(r"[^0-9A-Za-z._-]+", "", version) or "latest"
    final_path = os.path.join(update_dir, f"DiskMap-Setup-{safe_ver}.exe")
    part_path = final_path + ".part"

    try:
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(req, timeout=30.0) as resp:
            header_len = resp.headers.get("Content-Length")
            total = int(header_len) if header_len and header_len.isdigit() else expected_size
            hasher = hashlib.sha256()
            downloaded = 0

            with open(part_path, "wb") as out:
                while True:
                    chunk = resp.read(131072)
                    if not chunk:
                        break
                    out.write(chunk)
                    hasher.update(chunk)
                    downloaded += len(chunk)
                    pct = int(min(100, round((downloaded / total) * 100))) if total > 0 else 0
                    with _lock:
                        _state["phase"] = "downloading"
                        _state["downloaded"] = downloaded
                        _state["total"] = total
                        _state["downloaded_label"] = format_bytes(downloaded)
                        _state["total_label"] = format_bytes(total) if total > 0 else ""
                        _state["pct"] = pct

        with _lock:
            _state["phase"] = "verifying"
            _state["pct"] = 100

        actual_sha = hasher.hexdigest().lower()
        if expected_sha and actual_sha != expected_sha:
            try:
                os.remove(part_path)
            except OSError:
                pass
            raise ValueError(
                "Yuklab olingan fayl SHA-256 nazorat summasiga mos kelmadi. Xavfsizlik uchun o‘rnatish bekor qilindi."
            )

        if os.path.exists(final_path):
            try:
                os.remove(final_path)
            except OSError:
                pass
        os.replace(part_path, final_path)

        with _lock:
            _state["phase"] = "ready"
            _state["ready_path"] = final_path
            _state["ready_version"] = version
            _state["error"] = None
    except Exception as exc:  # noqa: BLE001
        try:
            if os.path.exists(part_path):
                os.remove(part_path)
        except OSError:
            pass
        with _lock:
            _state["phase"] = "error"
            _state["error"] = f"Yuklab olishda xatolik: {exc}"


def start_download() -> dict:
    info = check_for_update(force=True)
    if not info.get("update_available"):
        raise RuntimeError("Yangi versiya mavjud emas.")
    if not _is_trusted_url(info["download_url"]):
        raise RuntimeError("Ishonchsiz yuklab olish havolasi.")

    with _lock:
        if _state["phase"] in ("downloading", "verifying", "installing"):
            return dict(_state)
        _state.update(
            {
                "phase": "downloading",
                "pct": 0,
                "downloaded": 0,
                "total": int(info.get("size") or 0),
                "downloaded_label": "0 B",
                "total_label": info.get("size_label") or "",
                "ready_path": None,
                "ready_version": None,
                "error": None,
                "info": info,
            }
        )

    t = threading.Thread(target=_download_worker, args=(info,), daemon=True)
    t.start()
    return get_status()


def install_ready_update() -> dict:
    with _lock:
        installer_path = _state.get("ready_path")
        phase = _state.get("phase")
        if phase != "ready" or not installer_path or not os.path.isfile(installer_path):
            raise RuntimeError("O‘rnatish uchun tayyor yangilanish fayli topilmadi.")
        _state["phase"] = "installing"
        _state["error"] = None

    # Launch Inno Setup installer silently; closes running app and auto-restarts updated version
    flags = 0x00000008 | 0x00000200  # DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP
    subprocess.Popen(
        [
            installer_path,
            "/SILENT",
            "/SUPPRESSMSGBOXES",
            "/NORESTART",
            "/CLOSEAPPLICATIONS",
            "/RESTARTAPPLICATIONS",
        ],
        creationflags=flags,
        close_fds=True,
    )

    # Gracefully shut down current DiskMap (and remove System Tray icon) after sending HTTP response
    def _deferred_quit() -> None:
        time.sleep(0.35)
        if _shutdown_callback is not None:
            try:
                _shutdown_callback()
                return
            except Exception:  # noqa: BLE001
                pass
        os._exit(0)

    threading.Thread(target=_deferred_quit, daemon=True).start()
    return {"ok": True, "installing": True}
