"""NTFS MFT scanner. Reads the Master File Table instead of walking folders.

This is the same class of approach WizTree uses: one sequential read of the
MFT, then an in-memory tree. Opening the raw volume usually needs Administrator.
If the volume cannot be opened, the caller falls back to a directory walk.
"""

from __future__ import annotations

import os
import struct
import threading
import time
from typing import Callable

from scanner import Node, format_bytes

GENERIC_READ = 0x80000000
FILE_SHARE_READ = 0x00000001
FILE_SHARE_WRITE = 0x00000002
OPEN_EXISTING = 3
FILE_BEGIN = 0

FSCTL_GET_NTFS_VOLUME_DATA = 0x00090064


class MftError(RuntimeError):
    pass


def _open_volume(letter: str):
    import ctypes
    from ctypes import wintypes

    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    CreateFileW = kernel32.CreateFileW
    CreateFileW.argtypes = [
        wintypes.LPCWSTR,
        wintypes.DWORD,
        wintypes.DWORD,
        wintypes.LPVOID,
        wintypes.DWORD,
        wintypes.DWORD,
        wintypes.HANDLE,
    ]
    CreateFileW.restype = wintypes.HANDLE
    handle = CreateFileW(
        f"\\\\.\\{letter}:",
        GENERIC_READ,
        FILE_SHARE_READ | FILE_SHARE_WRITE,
        None,
        OPEN_EXISTING,
        0,
        None,
    )
    if handle == wintypes.HANDLE(-1).value or handle == 0xFFFFFFFFFFFFFFFF:
        err = ctypes.get_last_error()
        raise MftError(f"Volume ochilmadi (kod {err}). Administrator huquqi kerak bo‘lishi mumkin.")
    return handle, kernel32


def _read_at(kernel32, handle, offset: int, size: int) -> bytes:
    import ctypes
    from ctypes import wintypes

    class LARGE_INTEGER(ctypes.Structure):
        _fields_ = [("QuadPart", ctypes.c_longlong)]

    li = LARGE_INTEGER(offset)
    moved = kernel32.SetFilePointerEx(handle, li, None, FILE_BEGIN)
    if not moved:
        raise MftError("Disk pointer siljimadi")
    buf = ctypes.create_string_buffer(size)
    read = wintypes.DWORD(0)
    ok = kernel32.ReadFile(handle, buf, size, ctypes.byref(read), None)
    if not ok:
        raise MftError("Diskdan o‘qib bo‘lmadi")
    return buf.raw[: read.value]


def _close(kernel32, handle) -> None:
    kernel32.CloseHandle(handle)


def _fixup(record: bytearray, bytes_per_sector: int) -> None:
    if len(record) < 8 or record[0:4] != b"FILE":
        return
    usa_off, usa_count = struct.unpack_from("<HH", record, 4)
    if usa_count < 2 or usa_off + usa_count * 2 > len(record):
        return
    usn = record[usa_off : usa_off + 2]
    for i in range(1, usa_count):
        sector_end = i * bytes_per_sector
        if sector_end > len(record):
            break
        fix = record[usa_off + i * 2 : usa_off + i * 2 + 2]
        record[sector_end - 2 : sector_end] = fix
        _ = usn


def _decode_runs(record: bytes, attr_off: int) -> list[tuple[int, int]]:
    run_off = struct.unpack_from("<H", record, attr_off + 0x20)[0]
    pos = attr_off + run_off
    runs: list[tuple[int, int]] = []
    lcn = 0
    while pos < len(record):
        header = record[pos]
        if header == 0:
            break
        pos += 1
        len_size = header & 0x0F
        off_size = header >> 4
        if len_size == 0 or pos + len_size + off_size > len(record):
            break
        length = int.from_bytes(record[pos : pos + len_size], "little")
        pos += len_size
        if off_size:
            raw = record[pos : pos + off_size]
            pos += off_size
            offset = int.from_bytes(raw, "little", signed=False)
            if raw[-1] & 0x80:
                offset -= 1 << (off_size * 8)
            lcn += offset
            runs.append((lcn, length))
        else:
            runs.append((-1, length))  # sparse
    return runs


def _read_runs(kernel32, handle, runs: list[tuple[int, int]], cluster_size: int) -> bytes:
    chunks = []
    for lcn, length in runs:
        size = length * cluster_size
        if lcn < 0:
            chunks.append(b"\x00" * size)
        else:
            chunks.append(_read_at(kernel32, handle, lcn * cluster_size, size))
    return b"".join(chunks)


def _parse_filename(value: bytes) -> tuple[int, str, int, int] | None:
    if len(value) < 0x42:
        return None
    parent = struct.unpack_from("<Q", value, 0)[0] & 0x0000FFFFFFFFFFFF
    real_size = struct.unpack_from("<Q", value, 0x30)[0]
    name_len = value[0x40]
    namespace = value[0x41]
    name_bytes = value[0x42 : 0x42 + name_len * 2]
    try:
        name = name_bytes.decode("utf-16le", errors="ignore")
    except Exception:
        return None
    return parent, name, namespace, real_size


def _iter_attrs(record: bytes):
    if len(record) < 0x18 or record[0:4] != b"FILE":
        return
    flags = struct.unpack_from("<H", record, 0x16)[0]
    if not (flags & 0x01):
        return
    off = struct.unpack_from("<H", record, 0x14)[0]
    while off + 8 <= len(record):
        attr_type, attr_len = struct.unpack_from("<II", record, off)
        if attr_type == 0xFFFFFFFF or attr_len < 16:
            break
        if off + attr_len > len(record):
            break
        nonres = record[off + 8]
        name_len = record[off + 9]
        yield attr_type, nonres, name_len, off, attr_len, flags
        off += attr_len


def scan_volume_mft(
    root: str,
    cancel: threading.Event | None = None,
    progress: Callable[[dict], None] | None = None,
) -> tuple[Node, list[dict], dict]:
    if os.name != "nt":
        raise MftError("MFT faqat Windowsda ishlaydi")
    letter = root[0].upper()
    started = time.time()
    handle, kernel32 = _open_volume(letter)
    try:
        boot = _read_at(kernel32, handle, 0, 512)
        if boot[3:7] != b"NTFS":
            raise MftError("Bu disk NTFS emas")
        bytes_per_sector = struct.unpack_from("<H", boot, 0x0B)[0]
        sectors_per_cluster = boot[0x0D]
        cluster_size = bytes_per_sector * sectors_per_cluster
        mft_cluster = struct.unpack_from("<Q", boot, 0x30)[0]
        clusters_per_record = struct.unpack_from("<b", boot, 0x40)[0]
        if clusters_per_record < 0:
            record_size = 1 << (-clusters_per_record)
        else:
            record_size = clusters_per_record * cluster_size

        if progress:
            progress({"pct": 8, "message": "MFT yozuvi o‘qilmoqda", "current": f"{letter}:\\$MFT"})

        first = bytearray(_read_at(kernel32, handle, mft_cluster * cluster_size, record_size))
        _fixup(first, bytes_per_sector)
        mft_runs: list[tuple[int, int]] = []
        mft_size = 0
        for attr_type, nonres, name_len, off, attr_len, flags in _iter_attrs(first):
            if attr_type == 0x80 and name_len == 0 and nonres:
                mft_runs = _decode_runs(first, off)
                mft_size = struct.unpack_from("<Q", first, off + 0x30)[0]
                break
        if not mft_runs:
            raise MftError("MFT data runlari topilmadi")

        if progress:
            progress({"pct": 14, "message": f"MFT o‘qilmoqda ({format_bytes(mft_size)})", "current": f"{letter}:\\$MFT"})

        mft = _read_runs(kernel32, handle, mft_runs, cluster_size)
        if mft_size:
            mft = mft[:mft_size]
    finally:
        _close(kernel32, handle)

    record_count = len(mft) // record_size
    # rec_no -> (parent, name, size, is_dir, namespace_rank)
    entries: dict[int, tuple[int, str, int, bool]] = {}
    files = 0
    dirs = 0

    for i in range(record_count):
        if cancel is not None and cancel.is_set():
            raise MftError("Bekor qilindi")
        raw = bytearray(mft[i * record_size : (i + 1) * record_size])
        if raw[0:4] != b"FILE":
            continue
        _fixup(raw, bytes_per_sector)
        rec = bytes(raw)
        flags = struct.unpack_from("<H", rec, 0x16)[0]
        if not (flags & 0x01):
            continue
        is_dir = bool(flags & 0x02)
        best_name = None
        best_ns = 99
        parent = None
        data_size = 0
        fname_size = 0
        for attr_type, nonres, name_len, off, attr_len, _flags in _iter_attrs(rec):
            if attr_type == 0x30 and not nonres:
                val_len, val_off = struct.unpack_from("<IH", rec, off + 0x10)
                value = rec[off + val_off : off + val_off + val_len]
                parsed = _parse_filename(value)
                if not parsed:
                    continue
                p, name, ns, real_size = parsed
                # Prefer Win32 (1) or POSIX (0) over DOS (2)
                rank = {1: 0, 3: 1, 0: 2, 2: 3}.get(ns, 4)
                if rank < best_ns:
                    best_ns = rank
                    best_name = name
                    parent = p
                    fname_size = real_size
            elif attr_type == 0x80 and name_len == 0:
                if nonres:
                    data_size = struct.unpack_from("<Q", rec, off + 0x30)[0]
                else:
                    data_size = struct.unpack_from("<I", rec, off + 0x10)[0]
        if best_name is None or parent is None:
            continue
        size = 0 if is_dir else (data_size or fname_size)
        entries[i] = (parent, best_name, size, is_dir)
        if is_dir:
            dirs += 1
        else:
            files += 1
        if progress and i % 20000 == 0:
            pct = 20 + int((i / max(1, record_count)) * 60)
            progress(
                {
                    "pct": pct,
                    "files": files,
                    "dirs": dirs,
                    "message": "MFT yozuvlari o‘qilmoqda",
                    "current": best_name,
                }
            )

    # Build tree. Root directory is record 5.
    nodes: dict[int, Node] = {}
    root_node = Node(name=f"{letter}:", path=f"{letter}:\\", is_dir=True)
    nodes[5] = root_node

    def ensure_dir(rec_no: int) -> Node | None:
        if rec_no in nodes:
            return nodes[rec_no]
        info = entries.get(rec_no)
        if not info:
            return None
        parent, name, _size, is_dir = info
        if not is_dir:
            return None
        parent_node = ensure_dir(parent) if parent != rec_no else root_node
        if parent_node is None:
            parent_node = root_node
        path = parent_node.path.rstrip("\\") + "\\" + name
        node = Node(name=name, path=path, is_dir=True)
        parent_node.children.append(node)
        nodes[rec_no] = node
        return node

    large: list[tuple[int, str]] = []
    for rec_no, (parent, name, size, is_dir) in entries.items():
        if rec_no == 5:
            continue
        if is_dir:
            ensure_dir(rec_no)
            continue
        parent_node = ensure_dir(parent) or root_node
        path = parent_node.path.rstrip("\\") + "\\" + name
        child = Node(name=name, path=path, is_dir=False, size=size, file_count=1)
        parent_node.children.append(child)
        if size:
            large.append((size, path))

    def rollup(node: Node) -> int:
        total = 0
        fcount = 0
        dcount = 0
        for child in node.children:
            if child.is_dir:
                total += rollup(child)
                fcount += child.file_count
                dcount += 1 + child.dir_count
            else:
                total += child.size
                fcount += 1
        node.size = total
        node.file_count = fcount
        node.dir_count = dcount
        return total

    rollup(root_node)
    large.sort(reverse=True)
    large_files = [
        {"path": p, "size": s, "size_label": format_bytes(s), "name": os.path.basename(p)}
        for s, p in large[:80]
    ]
    if progress:
        progress(
            {
                "pct": 96,
                "files": root_node.file_count,
                "dirs": root_node.dir_count,
                "bytes": root_node.size,
                "message": "MFT daraxti yig‘ildi",
                "current": root_node.path,
            }
        )
    stats = {
        "records": record_count,
        "elapsed": round(time.time() - started, 2),
        "mft_bytes": len(mft),
    }
    return root_node, large_files, stats
