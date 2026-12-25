from __future__ import annotations

import ctypes
import os
import sys


def is_admin() -> bool:
    try:
        return bool(ctypes.windll.shell32.IsUserAnAdmin())
    except Exception:
        return False


def relaunch_as_admin() -> bool:
    if is_admin():
        return True
    if getattr(sys, "frozen", False):
        target = sys.executable
        params = " ".join(f'"{arg}"' for arg in sys.argv[1:])
    else:
        target = sys.executable
        desktop = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "desktop.py"))
        params = f'"{desktop}"'
    rc = ctypes.windll.shell32.ShellExecuteW(None, "runas", target, params, None, 1)
    return rc > 32
