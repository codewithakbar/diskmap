from __future__ import annotations

import os
import subprocess
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

import admin
import cleaner
import scanner
import telemetry
import updater
from paths import frontend_dist
from version import APP_VERSION

FRONTEND_DIST = frontend_dist()

app = FastAPI(title="DiskMap", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class ScanRequest(BaseModel):
    path: str = Field(default="C:\\")


class CleanRequest(BaseModel):
    ids: list[str]


class TelemetryRequest(BaseModel):
    enabled: bool | None = None
    theme: str | None = None


@app.on_event("startup")
def on_startup():
    telemetry.start_session()


@app.get("/api/telemetry")
def telemetry_get():
    return telemetry.get_settings()


@app.post("/api/telemetry")
def telemetry_set(body: TelemetryRequest):
    return telemetry.update_settings(enabled=body.enabled, theme=body.theme)


class OpenRequest(BaseModel):
    path: str


@app.get("/api/health")
def health():
    return {"ok": True, "name": "DiskMap", "admin": admin.is_admin(), "version": APP_VERSION}


@app.get("/api/update/check")
def update_check(force: bool = False):
    return updater.check_for_update(force=force)


@app.get("/api/update/status")
def update_status():
    return updater.get_status()


@app.post("/api/update/download")
def update_download():
    try:
        return updater.start_download()
    except RuntimeError as exc:
        raise HTTPException(400, str(exc)) from exc


@app.post("/api/update/install")
def update_install():
    try:
        return updater.install_ready_update()
    except RuntimeError as exc:
        raise HTTPException(400, str(exc)) from exc


@app.post("/api/relaunch-admin")
def relaunch_admin():
    ok = admin.relaunch_as_admin()
    return {"ok": ok, "admin": admin.is_admin()}


@app.get("/api/drives")
def drives():
    return {"drives": scanner.list_drives()}


@app.post("/api/scan")
def start_scan(body: ScanRequest):
    path = os.path.abspath(body.path)
    if not os.path.exists(path):
        raise HTTPException(404, "Yo‘l topilmadi")
    try:
        scanner.start_scan_thread(path)
    except RuntimeError as exc:
        raise HTTPException(409, str(exc)) from exc
    return {"ok": True, "path": path}


@app.get("/api/scan/status")
def scan_status():
    with scanner.STATE.lock:
        res = {
            "running": scanner.STATE.running,
            "progress": scanner.STATE.progress,
            "error": scanner.STATE.error,
            "result": scanner.STATE.result,
        }
    if not res["running"] and res["result"]:
        telemetry.track_scan_if_new(res["result"])
    return res


@app.post("/api/scan/cancel")
def scan_cancel():
    scanner.STATE.cancel.set()
    return {"ok": True}


@app.get("/api/folder")
def folder(path: str):
    data = scanner.get_folder(path)
    if data is None:
        raise HTTPException(404, "Bu papka hali skaner qilinmagan")
    return data


@app.get("/api/cleanup/preview")
def cleanup_preview():
    return {"targets": cleaner.preview()}


@app.post("/api/cleanup")
def cleanup_run(body: CleanRequest):
    if not body.ids:
        raise HTTPException(400, "Hech narsa tanlanmagan")
    out = cleaner.clean(body.ids)
    telemetry.track_cleanup(int(out.get("deleted") or 0), body.ids)
    return out


@app.post("/api/open")
def open_in_explorer(body: OpenRequest):
    path = os.path.abspath(body.path)
    if not os.path.exists(path):
        raise HTTPException(404, "Yo‘l topilmadi")
    if os.path.isdir(path):
        subprocess.Popen(["explorer", path])
    else:
        subprocess.Popen(["explorer", "/select,", path])
    return {"ok": True}


if FRONTEND_DIST.exists():
    app.mount("/assets", StaticFiles(directory=FRONTEND_DIST / "assets"), name="assets")

    @app.get("/{full_path:path}")
    def spa(full_path: str):
        candidate = FRONTEND_DIST / full_path
        if full_path and candidate.exists() and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(FRONTEND_DIST / "index.html")
