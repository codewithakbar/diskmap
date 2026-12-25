"""DiskMap Windows desktop entry. Opens a native window with Windows System Tray support."""

from __future__ import annotations

import ctypes
import os
import socket
import sys
import threading
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BACKEND = ROOT / "backend"
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))
if getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS"):
    meipass = Path(sys._MEIPASS)
    if str(meipass) not in sys.path:
        sys.path.insert(0, str(meipass))
    backend_frozen = meipass / "backend"
    if backend_frozen.exists() and str(backend_frozen) not in sys.path:
        sys.path.insert(0, str(backend_frozen))

# Windows 11 DWM attributes for native titlebar & border theming
DWMWA_USE_IMMERSIVE_DARK_MODE = 20
DWMWA_BORDER_COLOR = 34
DWMWA_CAPTION_COLOR = 35
DWMWA_TEXT_COLOR = 36

# Win32 icon constants
WM_SETICON = 0x0080
ICON_SMALL = 0
ICON_BIG = 1
IMAGE_ICON = 1
LR_LOADFROMFILE = 0x0010


def _rgb_to_colorref(r: int, g: int, b: int) -> int:
    return (b << 16) | (g << 8) | r


TITLEBAR_PALETTE = {
    "dark": {
        "immersive_dark": 1,
        "caption": _rgb_to_colorref(0x0B, 0x1A, 0x2E),  # #0B1A2E lojuvard
        "text": _rgb_to_colorref(0xF2, 0xE9, 0xD8),  # #F2E9D8 ganch
        "border": _rgb_to_colorref(0x22, 0x3D, 0x5E),  # #223D5E
        "bg_hex": "#0B1A2E",
    },
    "light": {
        "immersive_dark": 0,
        "caption": _rgb_to_colorref(0xF4, 0xED, 0xE0),  # #F4EDE0 warm ganch
        "text": _rgb_to_colorref(0x14, 0x23, 0x3A),  # #14233A deep ink
        "border": _rgb_to_colorref(0xD9, 0xCE, 0xBA),  # #D9CEBA
        "bg_hex": "#F4EDE0",
    },
}


def find_icon_path() -> Path | None:
    candidates = []
    if getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS"):
        candidates.append(Path(sys._MEIPASS) / "assets" / "diskmap.ico")
    candidates.append(ROOT / "assets" / "diskmap.ico")
    for p in candidates:
        if p.exists():
            return p
    return None


def detect_windows_theme() -> str:
    """Return 'dark' or 'light' based on Windows user theme preference."""
    if sys.platform != "win32":
        return "dark"
    try:
        import winreg

        with winreg.OpenKey(
            winreg.HKEY_CURRENT_USER,
            r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize",
        ) as key:
            val, _ = winreg.QueryValueEx(key, "AppsUseLightTheme")
            return "light" if int(val) == 1 else "dark"
    except Exception:  # noqa: BLE001
        return "dark"


def _get_hwnd(window) -> int:
    native = getattr(window, "native", None)
    if native is not None:
        handle = getattr(native, "Handle", None)
        if handle is not None:
            try:
                return int(handle.ToInt64())
            except Exception:  # noqa: BLE001
                try:
                    return int(handle)
                except Exception:  # noqa: BLE001
                    pass
    if sys.platform == "win32":
        try:
            hwnd = ctypes.windll.user32.FindWindowW(None, "DiskMap")
            if hwnd:
                return int(hwnd)
        except Exception:  # noqa: BLE001
            pass
    return 0


def apply_dwm_titlebar(window, mode: str) -> bool:
    """Match native Windows 11 titlebar, text, and border to the KOSHIN palette."""
    if sys.platform != "win32":
        return False
    hwnd = _get_hwnd(window)
    if not hwnd:
        return False
    palette = TITLEBAR_PALETTE["light" if mode == "light" else "dark"]
    try:
        dwm = ctypes.windll.dwmapi
        for attr, value in (
            (DWMWA_USE_IMMERSIVE_DARK_MODE, palette["immersive_dark"]),
            (DWMWA_CAPTION_COLOR, palette["caption"]),
            (DWMWA_TEXT_COLOR, palette["text"]),
            (DWMWA_BORDER_COLOR, palette["border"]),
        ):
            c_val = ctypes.c_int(value)
            dwm.DwmSetWindowAttribute(
                ctypes.c_void_p(hwnd),
                ctypes.c_uint(attr),
                ctypes.byref(c_val),
                ctypes.sizeof(c_val),
            )
        return True
    except Exception:  # noqa: BLE001
        return False


def apply_window_icon(window, ico_path: Path | None) -> bool:
    """Apply Koshin .ico to native titlebar (16px) and Taskbar/Alt-Tab (48px)."""
    if sys.platform != "win32" or ico_path is None or not ico_path.exists():
        return False
    applied = False
    ico_str = str(ico_path)

    native = getattr(window, "native", None)
    if native is not None:
        try:
            import System.Drawing  # type: ignore[import-not-found]

            native.Icon = System.Drawing.Icon(ico_str)
            applied = True
        except Exception:  # noqa: BLE001
            pass

    hwnd = _get_hwnd(window)
    if hwnd:
        try:
            user32 = ctypes.windll.user32
            user32.LoadImageW.restype = ctypes.c_void_p
            h_small = user32.LoadImageW(None, ico_str, IMAGE_ICON, 16, 16, LR_LOADFROMFILE)
            h_big = user32.LoadImageW(None, ico_str, IMAGE_ICON, 48, 48, LR_LOADFROMFILE)
            if h_small:
                user32.SendMessageW(
                    ctypes.c_void_p(hwnd), WM_SETICON, ICON_SMALL, ctypes.c_void_p(h_small)
                )
                applied = True
            if h_big:
                user32.SendMessageW(
                    ctypes.c_void_p(hwnd), WM_SETICON, ICON_BIG, ctypes.c_void_p(h_big)
                )
                applied = True
        except Exception:  # noqa: BLE001
            pass
    return applied


class TrayController:
    """Native Windows System Tray (NotifyIcon) controller on WinForms UI thread."""

    def __init__(self, window, ico_path: Path | None, initial_mode: str, server) -> None:
        self.window = window
        self.ico_path = ico_path
        self.current_mode = initial_mode
        self.server = server
        self.quitting = False
        self._tray = None
        self._menu = None
        self._refs: list[object] = []
        self._hint_shown = False

    def _run_on_ui(self, fn) -> None:
        native = getattr(self.window, "native", None)
        if native is None:
            return
        try:
            import System  # type: ignore[import-not-found]

            if native.InvokeRequired:
                native.BeginInvoke(System.Action(fn))
            else:
                fn()
        except Exception:  # noqa: BLE001
            try:
                fn()
            except Exception:  # noqa: BLE001
                pass

    def setup(self) -> None:
        """Create the native Windows System Tray icon and Uzbek context menu."""
        if sys.platform != "win32" or self._tray is not None:
            return

        def _create() -> None:
            if self._tray is not None:
                return
            import System.Drawing as Drawing  # type: ignore[import-not-found]
            import System.Windows.Forms as WinForms  # type: ignore[import-not-found]

            tray = WinForms.NotifyIcon()
            tray.Text = "DiskMap — Disk tahlili"
            if self.ico_path and self.ico_path.exists():
                tray.Icon = Drawing.Icon(str(self.ico_path))
            else:
                native = getattr(self.window, "native", None)
                if native is not None and getattr(native, "Icon", None) is not None:
                    tray.Icon = native.Icon

            menu = WinForms.ContextMenuStrip()

            open_item = WinForms.ToolStripMenuItem("DiskMap’ni ochish")
            open_item.Font = Drawing.Font(open_item.Font, Drawing.FontStyle.Bold)
            on_open = lambda _s, _e: self.restore()
            open_item.Click += on_open

            quit_item = WinForms.ToolStripMenuItem("To‘liq chiqish")
            on_quit = lambda _s, _e: self.quit_app()
            quit_item.Click += on_quit

            menu.Items.Add(open_item)
            menu.Items.Add(WinForms.ToolStripSeparator())
            menu.Items.Add(quit_item)

            tray.ContextMenuStrip = menu

            def _on_mouse_click(_sender, args) -> None:
                if args.Button == WinForms.MouseButtons.Left:
                    self.restore()

            on_dbl = lambda _s, _e: self.restore()
            tray.MouseClick += _on_mouse_click
            tray.DoubleClick += on_dbl
            tray.Visible = True

            self._tray = tray
            self._menu = menu
            self._refs = [open_item, quit_item, on_open, on_quit, _on_mouse_click, on_dbl]

        self._run_on_ui(_create)

    def hide_to_tray(self) -> None:
        """Hide window to Windows hidden icons tray while keeping backend alive."""

        def _hide() -> None:
            native = getattr(self.window, "native", None)
            if native is None:
                return
            native.ShowInTaskbar = False
            native.Hide()
            if self._tray is not None and not self._hint_shown:
                self._hint_shown = True
                try:
                    import System.Windows.Forms as WinForms  # type: ignore[import-not-found]

                    self._tray.ShowBalloonTip(
                        2600,
                        "DiskMap orqa fonda ishlamoqda",
                        "Qayta ochish uchun yashirin ikonlar (^) ichidan DiskMap’ni bosing.",
                        getattr(WinForms.ToolTipIcon, "None"),
                    )
                except Exception:  # noqa: BLE001
                    pass

        self._run_on_ui(_hide)

    def restore(self) -> None:
        """Bring DiskMap back from tray to foreground."""

        def _show() -> None:
            import System.Windows.Forms as WinForms  # type: ignore[import-not-found]

            native = getattr(self.window, "native", None)
            if native is None:
                return
            native.ShowInTaskbar = True
            if not native.Visible:
                native.Show()
            if native.WindowState == WinForms.FormWindowState.Minimized:
                native.WindowState = WinForms.FormWindowState.Normal
            native.BringToFront()
            native.Activate()
            apply_dwm_titlebar(self.window, self.current_mode)
            apply_window_icon(self.window, self.ico_path)

        self._run_on_ui(_show)

    def dispose(self) -> None:
        """Remove tray icon cleanly so no ghost icon lingers in Windows tray."""
        tray = self._tray
        if tray is None:
            return
        self._tray = None

        def _cleanup() -> None:
            try:
                tray.Visible = False
                tray.Dispose()
            except Exception:  # noqa: BLE001
                pass

        self._run_on_ui(_cleanup)

    def quit_app(self) -> None:
        """Fully terminate DiskMap from the System Tray menu."""
        self.quitting = True
        self.dispose()
        self.server.should_exit = True

        def _close() -> None:
            native = getattr(self.window, "native", None)
            if native is not None:
                try:
                    native.Close()
                    return
                except Exception:  # noqa: BLE001
                    pass
            try:
                self.window.destroy()
            except Exception:  # noqa: BLE001
                os._exit(0)

        self._run_on_ui(_close)


class WindowBridge:
    """Minimal UI bridge so React keeps the native titlebar synced with theme changes."""

    def __init__(self) -> None:
        self.window = None
        self.tray: TrayController | None = None

    def set_titlebar_theme(self, mode: str) -> bool:
        resolved = "light" if mode == "light" else "dark"
        if self.tray is not None:
            self.tray.current_mode = resolved
        if self.window is None:
            return False
        return apply_dwm_titlebar(self.window, resolved)


def free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def wait_ready(url: str, timeout: float = 20.0) -> None:
    deadline = time.time() + timeout
    last_error = None
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=1) as response:
                if response.status == 200:
                    return
        except Exception as exc:  # noqa: BLE001
            last_error = exc
            time.sleep(0.15)
    raise RuntimeError(f"DiskMap ichki xizmati ishga tushmadi: {last_error}")


def main() -> None:
    if sys.platform == "win32":
        try:
            ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID("DiskMap.Koshin.Desktop")
        except Exception:  # noqa: BLE001
            pass

    import uvicorn
    import webview

    import updater
    from app import app

    # Named Win32 mutex so Inno Setup detects running DiskMap cleanly during upgrades
    _mutex_handle = None
    if sys.platform == "win32":
        try:
            _mutex_handle = ctypes.windll.kernel32.CreateMutexW(
                None, False, "DiskMap_Koshin_Running"
            )
        except Exception:  # noqa: BLE001
            pass

    port = free_port()
    config = uvicorn.Config(
        app,
        host="127.0.0.1",
        port=port,
        log_level="warning",
        access_log=False,
    )
    server = uvicorn.Server(config)
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    wait_ready(f"http://127.0.0.1:{port}/api/health")

    initial_mode = detect_windows_theme()
    ico_path = find_icon_path()
    bridge = WindowBridge()

    window = webview.create_window(
        "DiskMap",
        f"http://127.0.0.1:{port}/",
        width=1240,
        height=780,
        min_size=(1000, 650),
        background_color=TITLEBAR_PALETTE[initial_mode]["bg_hex"],
        text_select=True,
        js_api=bridge,
    )
    tray = TrayController(window, ico_path, initial_mode, server)
    bridge.window = window
    bridge.tray = tray
    updater.set_shutdown_callback(tray.quit_app)

    def on_shown() -> None:
        # Apply titlebar palette, Koshin icon, and Windows System Tray icon
        for _ in range(10):
            if apply_dwm_titlebar(window, initial_mode):
                apply_window_icon(window, ico_path)
                break
            time.sleep(0.05)
        tray.setup()

    def on_closing() -> bool:
        # Clicking X hides DiskMap to Windows System Tray unless user chose "To'liq chiqish"
        if tray.quitting:
            tray.dispose()
            return True
        tray.hide_to_tray()
        return False

    window.events.shown += on_shown
    window.events.closing += on_closing

    try:
        webview.start(icon=str(ico_path) if ico_path else None)
    finally:
        tray.dispose()
        server.should_exit = True


if __name__ == "__main__":
    main()
