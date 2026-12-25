"""Fast Windows disk scanner.

Tries an NTFS MFT pass first (seconds on a full drive when the process can
open the volume). Falls back to a parallel FindFirstFile/scandir walk.
"""

from __future__ import annotations

import os
import string
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass, field
from typing import Callable

ProgressCb = Callable[[dict], None]

FILE_ATTRIBUTE_DIRECTORY = 0x10
FILE_ATTRIBUTE_REPARSE_POINT = 0x400
SKIP_DIR_NAMES = {
    "System Volume Information",
}


def format_bytes(n: int) -> str:
    n = max(0, int(n))
    units = ["B", "KB", "MB", "GB", "TB"]
    value = float(n)
    for unit in units:
        if value < 1024 or unit == units[-1]:
            if unit == "B":
                return f"{int(value)} {unit}"
            return f"{value:.2f} {unit}"
        value /= 1024
    return f"{n} B"


def list_drives() -> list[dict]:
    drives = []
    for letter in string.ascii_uppercase:
        root = f"{letter}:\\"
        if not os.path.exists(root):
            continue
        try:
            usage = os.statvfs(root) if hasattr(os, "statvfs") else None
        except OSError:
            usage = None
        try:
            import shutil

            total, used, free = shutil.disk_usage(root)
        except OSError:
            continue
        drives.append(
            {
                "id": f"{letter}:",
                "path": root,
                "total": total,
                "used": used,
                "free": free,
                "total_label": format_bytes(total),
                "used_label": format_bytes(used),
                "free_label": format_bytes(free),
                "used_pct": round((used / total) * 100, 1) if total else 0,
            }
        )
        _ = usage
    return drives


@dataclass
class Node:
    name: str
    path: str
    is_dir: bool
    size: int = 0
    file_bytes: int = 0
    own_files: int = 0
    children: list["Node"] = field(default_factory=list)
    file_count: int = 0
    dir_count: int = 0
    error: str | None = None

    def to_dict(self, depth: int = 1, max_children: int = 40) -> dict:
        kids = sorted(self.children, key=lambda c: c.size, reverse=True)
        payload = {
            "name": self.name,
            "path": self.path,
            "is_dir": self.is_dir,
            "size": self.size,
            "size_label": format_bytes(self.size),
            "file_count": self.file_count,
            "dir_count": self.dir_count,
            "error": self.error,
        }
        if depth > 0 and self.is_dir:
            payload["children"] = [
                child.to_dict(depth=depth - 1, max_children=max_children)
                for child in kids[:max_children]
            ]
            payload["child_total"] = len(kids)
        return payload


class ScanState:
    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.running = False
        self.progress = {
            "phase": "idle",
            "method": None,
            "current": "",
            "files": 0,
            "dirs": 0,
            "bytes": 0,
            "pct": 0,
            "elapsed": 0,
            "message": "",
        }
        self.result: dict | None = None
        self.error: str | None = None
        self.tree: Node | None = None
        self.folder_index: dict[str, Node] = {}
        self.large_files: list[dict] = []
        self.cancel = threading.Event()


STATE = ScanState()


def _is_reparse(entry: os.DirEntry) -> bool:
    try:
        st = entry.stat(follow_symlinks=False)
        return bool(getattr(st, "st_file_attributes", 0) & FILE_ATTRIBUTE_REPARSE_POINT)
    except OSError:
        return True


LARGE_FILES: list[tuple[int, str]] = []
LARGE_LOCK = threading.Lock()
PROGRESS = {"files": 0, "dirs": 0, "bytes": 0}


def _remember_large(size: int, path: str) -> None:
    if size < 32 * 1024 * 1024:
        return
    with LARGE_LOCK:
        LARGE_FILES.append((size, path))
        if len(LARGE_FILES) > 400:
            LARGE_FILES.sort(reverse=True)
            del LARGE_FILES[80:]


def _walk_dir(path: str, cancel: threading.Event, on_tick: Callable[[int, int, int], None]) -> Node:
    name = os.path.basename(path.rstrip("\\/")) or path
    node = Node(name=name, path=path, is_dir=True)
    stack = [node]
    files = 0
    dirs = 1
    nbytes = 0
    last_tick = 0.0

    while stack:
        if cancel.is_set():
            node.error = "Bekor qilindi"
            break
        current = stack.pop()
        try:
            with os.scandir(current.path) as it:
                for entry in it:
                    if cancel.is_set():
                        break
                    try:
                        if entry.is_symlink() or _is_reparse(entry):
                            continue
                        if entry.is_dir(follow_symlinks=False):
                            if entry.name in SKIP_DIR_NAMES:
                                continue
                            child = Node(name=entry.name, path=entry.path, is_dir=True)
                            current.children.append(child)
                            stack.append(child)
                            dirs += 1
                        elif entry.is_file(follow_symlinks=False):
                            try:
                                size = entry.stat(follow_symlinks=False).st_size
                            except OSError:
                                size = 0
                            current.size += size
                            current.file_bytes += size
                            current.own_files += 1
                            current.file_count += 1
                            files += 1
                            nbytes += size
                            _remember_large(size, entry.path)
                    except OSError:
                        continue
        except OSError as exc:
            current.error = str(exc)

        now = time.time()
        if now - last_tick > 0.25:
            on_tick(files, dirs, nbytes)
            last_tick = now

    _rollup(node)
    on_tick(files, dirs, nbytes)
    return node


def _rollup(node: Node) -> int:
    if not node.is_dir:
        return node.size
    total = node.file_bytes
    files = node.own_files
    dirs = 0
    for child in node.children:
        if child.is_dir:
            total += _rollup(child)
            files += child.file_count
            dirs += 1 + child.dir_count
        else:
            total += child.size
            files += 1
    node.size = total
    node.file_count = files
    node.dir_count = dirs
    return total


def _index_tree(node: Node, index: dict[str, Node]) -> None:
    if node.is_dir:
        index[os.path.normcase(os.path.abspath(node.path))] = node
        for child in node.children:
            if child.is_dir:
                _index_tree(child, index)


def _collect_large_files(node: Node, bag: list[tuple[int, str]], limit: int = 80) -> None:
    with LARGE_LOCK:
        bag.extend(LARGE_FILES)
    bag.sort(reverse=True)
    # unique paths
    seen = set()
    uniq = []
    for size, path in bag:
        key = os.path.normcase(path)
        if key in seen:
            continue
        seen.add(key)
        uniq.append((size, path))
        if len(uniq) >= limit:
            break
    bag[:] = uniq
    _ = node


def _top_level_entries(root: str) -> tuple[list[str], list[Node], int]:
    dirs: list[str] = []
    files: list[Node] = []
    file_bytes = 0
    try:
        with os.scandir(root) as it:
            for entry in it:
                try:
                    if entry.is_symlink() or _is_reparse(entry):
                        continue
                    if entry.is_dir(follow_symlinks=False):
                        if entry.name in SKIP_DIR_NAMES:
                            continue
                        dirs.append(entry.path)
                    elif entry.is_file(follow_symlinks=False):
                        size = entry.stat(follow_symlinks=False).st_size
                        files.append(
                            Node(
                                name=entry.name,
                                path=entry.path,
                                is_dir=False,
                                size=size,
                                file_count=1,
                            )
                        )
                        file_bytes += size
                except OSError:
                    continue
    except OSError:
        pass
    return dirs, files, file_bytes


def scan_path(path: str, progress: ProgressCb | None = None) -> dict:
    path = os.path.abspath(path)
    started = time.time()
    cancel = STATE.cancel
    cancel.clear()

    def emit(phase: str, **extra) -> None:
        payload = {
            "phase": phase,
            "elapsed": round(time.time() - started, 2),
            **extra,
        }
        with STATE.lock:
            STATE.progress.update(payload)
        if progress:
            progress(STATE.progress.copy())

    emit("starting", method=None, current=path, files=0, dirs=0, bytes=0, pct=1, message="Skaner ishga tushmoqda")

    with LARGE_LOCK:
        LARGE_FILES.clear()

    mft_result = None
    if os.name == "nt" and len(path) == 3 and path[1] == ":":
        emit("mft", method="ntfs-mft", current=path, pct=4, message="NTFS MFT orqali tez skan urinilmoqda")
        try:
            from mft_scan import scan_volume_mft

            mft_result = scan_volume_mft(path, cancel=cancel, progress=lambda p: emit("mft", method="ntfs-mft", **p))
        except Exception as exc:
            emit("fallback", method="parallel-walk", message=f"MFT ishlamadi, tezkor walk: {exc}")
            mft_result = None

    if mft_result is not None:
        tree, large_files, stats = mft_result
        method = "ntfs-mft"
    else:
        method = "parallel-walk"
        emit("walk", method=method, current=path, pct=6, message="Papkalar parallel skanerlanmoqda")
        tree, large_files, stats = _parallel_walk(path, cancel, emit)

    index: dict[str, Node] = {}
    _index_tree(tree, index)
    children = sorted(tree.children, key=lambda c: c.size, reverse=True)
    top = [c.to_dict(depth=0) for c in children[:30]]
    insights = build_insights(path, tree, large_files)

    result = {
        "path": path,
        "method": method,
        "elapsed": round(time.time() - started, 2),
        "size": tree.size,
        "size_label": format_bytes(tree.size),
        "file_count": tree.file_count,
        "dir_count": tree.dir_count,
        "children": top,
        "large_files": large_files[:40],
        "insights": insights,
        "stats": stats,
    }

    with STATE.lock:
        STATE.tree = tree
        STATE.folder_index = index
        STATE.large_files = large_files
        STATE.result = result
        STATE.running = False
        STATE.progress.update(
            {
                "phase": "done",
                "method": method,
                "pct": 100,
                "files": tree.file_count,
                "dirs": tree.dir_count,
                "bytes": tree.size,
                "elapsed": result["elapsed"],
                "message": "Skan tugadi",
                "current": path,
            }
        )
    if progress:
        progress(STATE.progress.copy())
    return result


def _parallel_walk(path: str, cancel: threading.Event, emit: ProgressCb) -> tuple[Node, list[dict], dict]:
    root_name = path.rstrip("\\/") or path
    root = Node(name=root_name, path=path, is_dir=True)
    dirs, files, file_bytes = _top_level_entries(path)
    root.children.extend(files)
    root.size += file_bytes
    root.file_count += len(files)
    for item in files:
        _remember_large(item.size, item.path)

    totals = {"files": root.file_count, "dirs": 1, "bytes": root.size}
    lock = threading.Lock()
    done = 0
    total_jobs = max(1, len(dirs))

    def tick(files_n: int, dirs_n: int, bytes_n: int) -> None:
        emit(
            "walk",
            method="parallel-walk",
            current=path,
            files=totals["files"] + files_n,
            dirs=totals["dirs"] + dirs_n,
            bytes=totals["bytes"] + bytes_n,
            pct=min(95, 6 + int(done / total_jobs * 88)),
            message="Papkalar parallel skanerlanmoqda",
        )

    workers = min(10, max(4, os.cpu_count() or 4))
    with ThreadPoolExecutor(max_workers=workers) as pool:
        futures = {pool.submit(_walk_dir, folder, cancel, tick): folder for folder in dirs}
        for fut in as_completed(futures):
            folder = futures[fut]
            try:
                child = fut.result()
            except Exception as exc:
                child = Node(name=os.path.basename(folder), path=folder, is_dir=True, error=str(exc))
            root.children.append(child)
            with lock:
                totals["files"] += child.file_count
                totals["dirs"] += 1 + child.dir_count
                totals["bytes"] += child.size
                done += 1
            emit(
                "walk",
                method="parallel-walk",
                current=folder,
                files=totals["files"],
                dirs=totals["dirs"],
                bytes=totals["bytes"],
                pct=min(95, 6 + int(done / total_jobs * 88)),
                message=f"{done}/{total_jobs} ta yuqori papka tayyor",
            )

    _rollup(root)
    large: list[tuple[int, str]] = []
    _collect_large_files(root, large)
    large_files = [
        {"path": p, "size": s, "size_label": format_bytes(s), "name": os.path.basename(p)}
        for s, p in large
    ]
    return root, large_files, {"workers": workers, "top_level_dirs": len(dirs)}


def get_folder(path: str) -> dict | None:
    key = os.path.normcase(os.path.abspath(path))
    with STATE.lock:
        node = STATE.folder_index.get(key)
        if node is None:
            return None
        data = node.to_dict(depth=1, max_children=80)
        data["parent"] = os.path.dirname(node.path.rstrip("\\/")) or node.path
        # Files are not kept in the tree; list them live for the current folder.
        live_files = []
        try:
            with os.scandir(node.path) as it:
                for entry in it:
                    try:
                        if entry.is_file(follow_symlinks=False) and not entry.is_symlink():
                            size = entry.stat(follow_symlinks=False).st_size
                            live_files.append(
                                {
                                    "name": entry.name,
                                    "path": entry.path,
                                    "is_dir": False,
                                    "size": size,
                                    "size_label": format_bytes(size),
                                    "file_count": 1,
                                    "dir_count": 0,
                                }
                            )
                    except OSError:
                        continue
        except OSError:
            pass
        children = list(data.get("children") or [])
        children.extend(live_files)
        children.sort(key=lambda c: c["size"], reverse=True)
        data["children"] = children[:80]
        data["child_total"] = len(children)
        return data


def build_insights(root: str, tree: Node, large_files: list[dict]) -> list[dict]:
    insights: list[dict] = []
    children = sorted(tree.children, key=lambda c: c.size, reverse=True)
    if children:
        top = children[0]
        insights.append(
            {
                "tone": "warning" if top.size > 20 * 1024**3 else "info",
                "title": "Eng katta papka",
                "body": f"{top.path} — {format_bytes(top.size)}",
            }
        )

    # Look for well-known junk hotspots if they exist in the tree.
    hotspots = [
        os.path.expandvars(r"%LOCALAPPDATA%\Temp"),
        os.path.expandvars(r"%LOCALAPPDATA%\npm-cache"),
        os.path.expandvars(r"%LOCALAPPDATA%\pip\cache"),
        r"C:\Windows\Temp",
        os.path.expandvars(r"%LOCALAPPDATA%\CrashDumps"),
    ]
    index: dict[str, Node] = {}
    _index_tree(tree, index)
    for hot in hotspots:
        node = index.get(os.path.normcase(os.path.abspath(hot)))
        if node and node.size >= 200 * 1024**2:
            insights.append(
                {
                    "tone": "danger" if node.size >= 2 * 1024**3 else "warning",
                    "title": "Katta kesh / temp",
                    "body": f"{node.path} — {format_bytes(node.size)}. Xavfsiz tozalash bo‘limida belgilash mumkin.",
                }
            )

    if large_files:
        biggest = large_files[0]
        insights.append(
            {
                "tone": "info",
                "title": "Eng katta fayl",
                "body": f"{biggest['path']} — {biggest['size_label']}",
            }
        )
    return insights[:8]


def start_scan_thread(path: str) -> None:
    with STATE.lock:
        if STATE.running:
            raise RuntimeError("Skan allaqachon ketmoqda")
        STATE.running = True
        STATE.error = None
        STATE.result = None
        STATE.cancel.clear()
        STATE.progress = {
            "phase": "starting",
            "method": None,
            "current": path,
            "files": 0,
            "dirs": 0,
            "bytes": 0,
            "pct": 0,
            "elapsed": 0,
            "message": "Navbatga qo‘yildi",
        }

    def runner() -> None:
        try:
            scan_path(path)
        except Exception as exc:
            with STATE.lock:
                STATE.running = False
                STATE.error = str(exc)
                STATE.progress.update({"phase": "error", "message": str(exc), "pct": 0})

    threading.Thread(target=runner, daemon=True).start()
