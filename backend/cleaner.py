"""Safe cleanup targets. Only known cache/temp locations can be cleaned."""

from __future__ import annotations

import os
import shutil
import stat
import time
from dataclasses import dataclass

from scanner import format_bytes


@dataclass(frozen=True)
class CleanTarget:
    id: str
    title: str
    path: str
    risk: str  # safe | caution
    note: str
    kind: str  # contents | folder | recycle


def _env(name: str) -> str:
    return os.path.expandvars(name)


def targets() -> list[CleanTarget]:
    local = _env(r"%LOCALAPPDATA%")
    roaming = _env(r"%APPDATA%")
    user = _env(r"%USERPROFILE%")
    return [
        CleanTarget(
            "user-temp",
            "Foydalanuvchi Temp",
            os.path.join(local, "Temp"),
            "safe",
            "O‘rnatuvchi qoldiqlari va vaqtinchalik fayllar. Band fayllar o‘tkazib yuboriladi.",
            "contents",
        ),
        CleanTarget(
            "windows-temp",
            "Windows Temp",
            r"C:\Windows\Temp",
            "safe",
            "Tizim vaqtinchalik fayllari. Ba’zilari uchun administrator kerak.",
            "contents",
        ),
        CleanTarget(
            "npm-cache",
            "npm kesh",
            os.path.join(local, "npm-cache"),
            "safe",
            "Keyingi npm install paketlarni qayta yuklaydi.",
            "contents",
        ),
        CleanTarget(
            "pip-cache",
            "pip kesh",
            os.path.join(local, "pip", "cache"),
            "safe",
            "Python paket keshi. Keyingi o‘rnatishda qayta yuklanadi.",
            "contents",
        ),
        CleanTarget(
            "crash-dumps",
            "Crash dump",
            os.path.join(local, "CrashDumps"),
            "safe",
            "Dastur qulashi dump fayllari.",
            "contents",
        ),
        CleanTarget(
            "cursor-cache",
            "Cursor kesh",
            os.path.join(roaming, "Cursor", "CachedData"),
            "safe",
            "Cursor CachedData. Suhbatlar bazasiga tegilmaydi.",
            "folder",
        ),
        CleanTarget(
            "cursor-gpu",
            "Cursor GPU kesh",
            os.path.join(roaming, "Cursor", "GPUCache"),
            "safe",
            "Grafik kesh. Qayta yaratiladi.",
            "folder",
        ),
        CleanTarget(
            "vscode-cache",
            "VS Code kesh",
            os.path.join(roaming, "Code", "CachedData"),
            "safe",
            "VS Code CachedData.",
            "folder",
        ),
        CleanTarget(
            "thumbcache",
            "Eskizlar keshi",
            os.path.join(local, "Microsoft", "Windows", "Explorer"),
            "caution",
            "Faqat thumbcache_*.db fayllari o‘chiriladi.",
            "thumbs",
        ),
        CleanTarget(
            "gradle-home",
            "Gradle home kesh",
            r"C:\gradle-home\caches",
            "caution",
            "Android/Flutter build keyingi safar sekinroq bo‘ladi.",
            "contents",
        ),
        CleanTarget(
            "user-gradle",
            "Foydalanuvchi .gradle keshi",
            os.path.join(user, ".gradle", "caches"),
            "caution",
            "Gradle dependency keshi.",
            "contents",
        ),
        CleanTarget(
            "recycle",
            "Savat",
            r"C:\$Recycle.Bin",
            "caution",
            "Savatdagi fayllar butunlay o‘chadi.",
            "recycle",
        ),
    ]


def _path_size(path: str) -> int:
    if not os.path.exists(path):
        return 0
    if os.path.isfile(path):
        try:
            return os.path.getsize(path)
        except OSError:
            return 0
    total = 0
    stack = [path]
    while stack:
        current = stack.pop()
        try:
            with os.scandir(current) as it:
                for entry in it:
                    try:
                        if entry.is_symlink():
                            continue
                        if entry.is_dir(follow_symlinks=False):
                            stack.append(entry.path)
                        elif entry.is_file(follow_symlinks=False):
                            total += entry.stat(follow_symlinks=False).st_size
                    except OSError:
                        continue
        except OSError:
            continue
    return total


def _target_size(target: CleanTarget) -> tuple[bool, int]:
    exists = os.path.exists(target.path)
    if not exists:
        return False, 0
    if target.kind == "thumbs":
        size = 0
        try:
            for name in os.listdir(target.path):
                if name.lower().startswith("thumbcache_") and name.lower().endswith(".db"):
                    size += _path_size(os.path.join(target.path, name))
        except OSError:
            size = 0
        return True, size
    return True, _path_size(target.path)


def preview() -> list[dict]:
    from concurrent.futures import ThreadPoolExecutor

    items = targets()
    rows = []
    with ThreadPoolExecutor(max_workers=min(8, len(items))) as pool:
        sizes = list(pool.map(_target_size, items))
    for target, (exists, size) in zip(items, sizes):
        rows.append(
            {
                "id": target.id,
                "title": target.title,
                "path": target.path,
                "risk": target.risk,
                "note": target.note,
                "exists": exists,
                "size": size,
                "size_label": format_bytes(size),
                "default_checked": target.risk == "safe" and size > 0,
            }
        )
    rows.sort(key=lambda r: r["size"], reverse=True)
    return rows


def _on_rm_error(func, path, _exc) -> None:
    try:
        os.chmod(path, stat.S_IWRITE)
        func(path)
    except OSError:
        pass


def _clear_contents(path: str) -> tuple[int, int, list[str]]:
    deleted = 0
    failed = 0
    errors: list[str] = []
    if not os.path.isdir(path):
        return 0, 0, ["Papka topilmadi"]
    try:
        names = os.listdir(path)
    except OSError as exc:
        return 0, 1, [str(exc)]
    for name in names:
        item = os.path.join(path, name)
        try:
            before = _path_size(item)
            if os.path.isdir(item) and not os.path.islink(item):
                shutil.rmtree(item, onerror=_on_rm_error)
            else:
                try:
                    os.chmod(item, stat.S_IWRITE)
                except OSError:
                    pass
                os.remove(item)
            if os.path.exists(item):
                failed += 1
                errors.append(item)
            else:
                deleted += before
        except OSError:
            failed += 1
            errors.append(item)
    return deleted, failed, errors[:12]


def _clear_folder(path: str) -> tuple[int, int, list[str]]:
    if not os.path.exists(path):
        return 0, 0, []
    before = _path_size(path)
    try:
        if os.path.isdir(path):
            shutil.rmtree(path, onerror=_on_rm_error)
        else:
            os.remove(path)
    except OSError as exc:
        return 0, 1, [str(exc)]
    if os.path.exists(path):
        leftover = _path_size(path)
        return max(0, before - leftover), 1, [path]
    return before, 0, []


def _clear_thumbs(path: str) -> tuple[int, int, list[str]]:
    deleted = 0
    failed = 0
    errors: list[str] = []
    if not os.path.isdir(path):
        return 0, 0, []
    try:
        names = os.listdir(path)
    except OSError as exc:
        return 0, 1, [str(exc)]
    for name in names:
        if not (name.lower().startswith("thumbcache_") and name.lower().endswith(".db")):
            continue
        item = os.path.join(path, name)
        try:
            before = os.path.getsize(item)
            os.remove(item)
            deleted += before
        except OSError:
            failed += 1
            errors.append(item)
    return deleted, failed, errors


def _empty_recycle() -> tuple[int, int, list[str]]:
    try:
        import ctypes

        # SHERB_NOCONFIRMATION | SHERB_NOPROGRESSUI | SHERB_NOSOUND
        flags = 0x00000001 | 0x00000002 | 0x00000004
        result = ctypes.windll.shell32.SHEmptyRecycleBinW(None, None, flags)
        if result not in (0, -2147418113):  # S_OK or already empty-ish
            return 0, 1, [f"Savat kod {result}"]
        return 0, 0, []
    except Exception as exc:
        return 0, 1, [str(exc)]


ALLOWED = {t.id: t for t in targets()}


def clean(ids: list[str]) -> dict:
    started = time.time()
    results = []
    total = 0
    for item_id in ids:
        target = ALLOWED.get(item_id)
        if target is None:
            results.append({"id": item_id, "ok": False, "error": "Ruxsat etilmagan nishon"})
            continue
        if target.kind == "contents":
            deleted, failed, errors = _clear_contents(target.path)
        elif target.kind == "folder":
            deleted, failed, errors = _clear_folder(target.path)
        elif target.kind == "thumbs":
            deleted, failed, errors = _clear_thumbs(target.path)
        elif target.kind == "recycle":
            before = _path_size(target.path)
            deleted, failed, errors = _empty_recycle()
            if failed == 0:
                deleted = before
        else:
            deleted, failed, errors = 0, 1, ["Noma’lum tur"]
        total += deleted
        results.append(
            {
                "id": target.id,
                "title": target.title,
                "ok": failed == 0,
                "deleted": deleted,
                "deleted_label": format_bytes(deleted),
                "failed": failed,
                "errors": errors,
            }
        )
    return {
        "deleted": total,
        "deleted_label": format_bytes(total),
        "elapsed": round(time.time() - started, 2),
        "results": results,
    }
