"""
1-command DiskMap build, Windows Installer compiler, and FREE GitHub Releases publisher.

Usage:
    python publish_release.py 1.0.0 "Birinchi barqaror reliz"
    python publish_release.py 1.1.0 "Yangi imkoniyatlar va tezlik yaxshilandi"

What it does:
  1. Updates APP_VERSION in backend/version.py
  2. Builds offline React frontend (npm run build)
  3. Builds native PyInstaller bundle (dist/DiskMap/DiskMap.exe)
  4. Compiles Inno Setup Windows Installer (release/DiskMap-Setup-<ver>.exe)
  5. Computes exact SHA-256 and writes release/latest.json
  6. Creates github.com/codewithakbar/diskmap-releases (public, releases-only) if needed
     and uploads DiskMap-Setup-<ver>.exe + latest.json to GitHub Releases (100% FREE CDN).
"""

from __future__ import annotations

import base64
import datetime as dt
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
FRONTEND_DIR = ROOT / "frontend"
BACKEND_VERSION_PY = ROOT / "backend" / "version.py"
VERSION_INFO_TXT = ROOT / "installer" / "version_info.txt"
ISS_SCRIPT = ROOT / "installer" / "DiskMap.iss"
RELEASE_DIR = ROOT / "release"

OWNER = "codewithakbar"
REPO = "diskmap-releases"
TIMESTAMP_URL = "http://timestamp.digicert.com"


def find_signtool() -> Path | None:
    found = shutil.which("signtool")
    if found:
        return Path(found)
    kits = Path(r"C:\Program Files (x86)\Windows Kits\10\bin")
    if kits.exists():
        matches = sorted(kits.glob("10.*/x64/signtool.exe"), reverse=True)
        if matches:
            return matches[0]
    return None


def sign_binary_if_configured(target: Path) -> bool:
    """
    Sign an EXE using Windows signtool.exe when a real Code Signing certificate
    is configured via environment variables:
      - SIGN_PFX_PATH (+ optional SIGN_PFX_PASSWORD) for .pfx/.p12 cert
      - SIGN_THUMBPRINT for USB EV token / Certum SimplySign / Windows cert store
      - SIGN_COMMAND custom template with {file} placeholder (e.g. Azure Trusted Signing / eSigner)
    """
    custom_cmd = (os.environ.get("SIGN_COMMAND") or "").strip()
    pfx_path = (os.environ.get("SIGN_PFX_PATH") or "").strip()
    pfx_pass = (os.environ.get("SIGN_PFX_PASSWORD") or "").strip()
    thumbprint = (os.environ.get("SIGN_THUMBPRINT") or "").strip()

    if not (custom_cmd or pfx_path or thumbprint):
        print(f"  [Sign] Sertifikat sozlanmagan — {target.name} imzosiz davom etadi.")
        return False

    if custom_cmd:
        cmd = custom_cmd.replace("{file}", str(target))
        print(f"  [Sign] Custom signer -> {target.name}")
        subprocess.run(cmd, shell=True, check=True)
        return True

    signtool = find_signtool()
    if signtool is None:
        raise FileNotFoundError("signtool.exe topilmadi (Windows SDK o‘rnatilgan bo‘lishi kerak).")

    args = [
        str(signtool),
        "sign",
        "/fd",
        "SHA256",
        "/tr",
        TIMESTAMP_URL,
        "/td",
        "SHA256",
        "/d",
        "DiskMap",
        "/du",
        "https://codewithakbar.github.io/diskmap-releases/",
    ]
    if pfx_path:
        args += ["/f", pfx_path]
        if pfx_pass:
            args += ["/p", pfx_pass]
    elif thumbprint:
        args += ["/sha1", thumbprint]
    args.append(str(target))

    print(f"  [Sign] signtool -> {target.name}")
    subprocess.run(args, check=True)
    return True


def find_iscc() -> Path:
    candidates = [
        Path(os.path.expandvars(r"%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe")),
        Path(r"C:\Program Files (x86)\Inno Setup 6\ISCC.exe"),
        Path(r"C:\Program Files\Inno Setup 6\ISCC.exe"),
    ]
    for p in candidates:
        if p.exists():
            return p
    found = shutil.which("ISCC")
    if found:
        return Path(found)
    raise FileNotFoundError("Inno Setup 6 (ISCC.exe) topilmadi.")


def get_github_token() -> str:
    env_tok = os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN")
    if env_tok:
        return env_tok.strip()
    proc = subprocess.run(
        ["git", "credential", "fill"],
        input="protocol=https\nhost=github.com\n\n",
        text=True,
        capture_output=True,
        check=False,
    )
    for line in proc.stdout.splitlines():
        if line.startswith("password="):
            tok = line.split("=", 1)[1].strip()
            if tok:
                return tok
    raise RuntimeError(
        "GitHub tokeni topilmadi. `gh auth login` bajaring yoki GITHUB_TOKEN o‘rnating."
    )


def gh_request(
    token: str,
    method: str,
    url: str,
    *,
    json_body: dict | None = None,
    raw_bytes: bytes | None = None,
    content_type: str = "application/json",
) -> tuple[int, dict | str]:
    headers = {
        "Authorization": f"token {token}",
        "Accept": "application/vnd.github+json",
        "User-Agent": "DiskMap-Publisher/1.0",
    }
    data = None
    if json_body is not None:
        data = json.dumps(json_body).encode("utf-8")
        headers["Content-Type"] = "application/json"
    elif raw_bytes is not None:
        data = raw_bytes
        headers["Content-Type"] = content_type

    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=180) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            try:
                return resp.status, json.loads(raw) if raw else {}
            except json.JSONDecodeError:
                return resp.status, raw
    except urllib.error.HTTPError as exc:
        raw = exc.read().decode("utf-8", errors="replace")
        try:
            return exc.code, json.loads(raw) if raw else {}
        except json.JSONDecodeError:
            return exc.code, raw


def update_version_py(version: str) -> None:
    content = BACKEND_VERSION_PY.read_text(encoding="utf-8")
    updated = re.sub(
        r'APP_VERSION\s*=\s*"[^"]+"',
        f'APP_VERSION = "{version}"',
        content,
        count=1,
    )
    BACKEND_VERSION_PY.write_text(updated, encoding="utf-8")

    # Keep Windows PE VersionInfo (installer/version_info.txt) synchronized
    if VERSION_INFO_TXT.exists():
        parts = [int(p) for p in version.split(".")]
        ver_tuple = f"({parts[0]}, {parts[1]}, {parts[2]}, 0)"
        vtxt = VERSION_INFO_TXT.read_text(encoding="utf-8")
        vtxt = re.sub(r"filevers=\([^)]+\)", f"filevers={ver_tuple}", vtxt)
        vtxt = re.sub(r"prodvers=\([^)]+\)", f"prodvers={ver_tuple}", vtxt)
        vtxt = re.sub(
            r"StringStruct\('FileVersion', '[^']+'\)",
            f"StringStruct('FileVersion', '{version}.0')",
            vtxt,
        )
        vtxt = re.sub(
            r"StringStruct\('ProductVersion', '[^']+'\)",
            f"StringStruct('ProductVersion', '{version}')",
            vtxt,
        )
        VERSION_INFO_TXT.write_text(vtxt, encoding="utf-8")

    print(f"[1/6] backend/version.py + version_info.txt -> {version}")


def run(cmd: list[str], cwd: Path) -> None:
    print("  $", " ".join(cmd))
    subprocess.run(cmd, cwd=str(cwd), check=True)


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        while True:
            chunk = f.read(1024 * 1024)
            if not chunk:
                break
            h.update(chunk)
    return h.hexdigest().lower()


def ensure_release_repo(token: str, version: str, installer_name: str) -> None:
    status, _ = gh_request(token, "GET", f"https://api.github.com/repos/{OWNER}/{REPO}")
    if status == 404:
        print(f"  Creating public release repository: {OWNER}/{REPO}")
        c_status, body = gh_request(
            token,
            "POST",
            "https://api.github.com/user/repos",
            json_body={
                "name": REPO,
                "description": "DiskMap — Windows disk joyini tahlil qilish va keshni xavfsiz tozalash ilovasi (rasmiy relizlar)",
                "private": False,
                "has_issues": True,
                "has_projects": False,
                "has_wiki": False,
                "auto_init": True,
            },
        )
        if c_status not in (200, 201):
            raise RuntimeError(f"Repozitoriya yaratishda xato ({c_status}): {body}")
    elif status != 200:
        raise RuntimeError(f"GitHub repozitoriyasini tekshirib bo‘lmadi ({status})")

    # Keep a clean Uzbek README with direct download button on the releases repo
    readme_text = f"""# DiskMap

Windows uchun disk joyini tahlil qiluvchi va kesh/temp fayllarni xavfsiz tozalovchi ilova (**Koshin** dizayni).

## Yuklab olish (Windows 10/11 · 64-bit)

- **Eng so‘nggi o‘rnatuvchi (`v{version}`)**: [DiskMap-Setup-{version}.exe](https://github.com/{OWNER}/{REPO}/releases/latest/download/{installer_name})
- **Barcha relizlar**: [GitHub Releases](https://github.com/{OWNER}/{REPO}/releases)

## Imkoniyatlar

- Disk to‘liqligi 8 qirrali girih yulduzida va atlas/adras chizig‘ida
- 2px ganch chokli Koshin treemap mozaikasi bilan eng katta papkalarni soniyalarda topish
- Kesh va vaqtinchalik fayllarni shaxsiy hujjatlarga tegmasdan xavfsiz tozalash
- 100% oflayn, o‘zbek tilida, Windows tizim treyida (`^`) ishlaydi
- Ilova ichidan 1 bosishda avtomatik yangilanish
"""
    readme_url = f"https://api.github.com/repos/{OWNER}/{REPO}/contents/README.md"
    g_status, existing = gh_request(token, "GET", readme_url)
    payload: dict = {
        "message": f"Update README for DiskMap v{version}",
        "content": base64.b64encode(readme_text.encode("utf-8")).decode("ascii"),
    }
    if g_status == 200 and isinstance(existing, dict) and existing.get("sha"):
        payload["sha"] = existing["sha"]
    gh_request(token, "PUT", readme_url, json_body=payload)


def publish_to_github(
    token: str,
    version: str,
    notes: str,
    installer_path: Path,
    manifest_path: Path,
) -> str:
    tag = f"v{version}"
    ensure_release_repo(token, version, installer_path.name)

    # Check if tag release already exists; if so, update it and replace assets
    rel_url = f"https://api.github.com/repos/{OWNER}/{REPO}/releases/tags/{tag}"
    st, rel = gh_request(token, "GET", rel_url)
    if st == 200 and isinstance(rel, dict):
        rel_id = rel["id"]
        gh_request(
            token,
            "PATCH",
            f"https://api.github.com/repos/{OWNER}/{REPO}/releases/{rel_id}",
            json_body={"name": f"DiskMap {tag}", "body": notes, "draft": False, "prerelease": False},
        )
        # Remove conflicting old assets with the same name
        for asset in rel.get("assets") or []:
            if asset.get("name") in (installer_path.name, manifest_path.name):
                gh_request(
                    token,
                    "DELETE",
                    f"https://api.github.com/repos/{OWNER}/{REPO}/releases/assets/{asset['id']}",
                )
    else:
        st, rel = gh_request(
            token,
            "POST",
            f"https://api.github.com/repos/{OWNER}/{REPO}/releases",
            json_body={
                "tag_name": tag,
                "name": f"DiskMap {tag}",
                "body": notes,
                "draft": False,
                "prerelease": False,
            },
        )
        if st not in (200, 201) or not isinstance(rel, dict):
            raise RuntimeError(f"GitHub Release yaratishda xato ({st}): {rel}")

    upload_base = str(rel["upload_url"]).split("{", 1)[0]

    for file_path, mime in (
        (installer_path, "application/octet-stream"),
        (manifest_path, "application/json"),
    ):
        print(f"  Uploading {file_path.name} ({file_path.stat().st_size / (1024*1024):.2f} MB)...")
        up_url = f"{upload_base}?name={urllib.parse.quote(file_path.name)}"
        u_st, u_body = gh_request(
            token,
            "POST",
            up_url,
            raw_bytes=file_path.read_bytes(),
            content_type=mime,
        )
        if u_st not in (200, 201):
            raise RuntimeError(f"{file_path.name} yuklashda xato ({u_st}): {u_body}")

    return str(rel.get("html_url") or f"https://github.com/{OWNER}/{REPO}/releases/tag/{tag}")


def main() -> None:
    if len(sys.argv) < 2:
        print('Ishlatish: python publish_release.py <versiya> ["Reliz izohi"]')
        print('Misol:     python publish_release.py 1.0.0 "Birinchi barqaror reliz"')
        sys.exit(1)

    version = sys.argv[1].strip().lstrip("vV")
    if not re.fullmatch(r"\d+\.\d+\.\d+", version):
        raise ValueError(f"Versiya X.Y.Z formatida bo‘lishi kerak (masalan, 1.0.0): {version}")
    notes = (
        sys.argv[2].strip()
        if len(sys.argv) >= 3
        else f"DiskMap v{version} yangilanishi."
    )

    iscc = find_iscc()
    token = get_github_token()

    update_version_py(version)

    print("[2/6] React frontend yig‘ilmoqda...")
    npm_cmd = "npm.cmd" if os.name == "nt" else "npm"
    run([npm_cmd, "run", "build"], cwd=FRONTEND_DIR)

    print("[3/6] PyInstaller orqali DiskMap.exe yig‘ilmoqda...")
    run([sys.executable, "-m", "PyInstaller", "--noconfirm", "--clean", "DiskMap.spec"], cwd=ROOT)
    sign_binary_if_configured(ROOT / "dist" / "DiskMap" / "DiskMap.exe")

    print("[4/6] Inno Setup orqali Windows installer yig‘ilmoqda...")
    RELEASE_DIR.mkdir(parents=True, exist_ok=True)
    run([str(iscc), f"/DAppVersion={version}", str(ISS_SCRIPT)], cwd=ROOT)

    installer_name = f"DiskMap-Setup-{version}.exe"
    installer_path = RELEASE_DIR / installer_name
    if not installer_path.is_file():
        raise FileNotFoundError(f"Installer yaratilmadi: {installer_path}")
    sign_binary_if_configured(installer_path)

    print("[5/6] SHA-256 hisoblanib latest.json yozilmoqda...")
    digest = sha256_file(installer_path)
    size = installer_path.stat().st_size
    download_url = f"https://github.com/{OWNER}/{REPO}/releases/download/v{version}/{installer_name}"
    manifest = {
        "version": version,
        "notes": notes,
        "url": download_url,
        "sha256": digest,
        "size": size,
        "published_at": dt.date.today().isoformat(),
    }
    manifest_path = RELEASE_DIR / "latest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"  Installer: {installer_path} ({size / (1024*1024):.2f} MB)")
    print(f"  SHA-256:   {digest}")

    print("[6/6] GitHub Releases (bepul CDN) ga yuklanmoqda...")
    html_url = publish_to_github(token, version, notes, installer_path, manifest_path)
    print("\nMUVAFFAQIYATLI YUKLANDI!")
    print(f"  Reliz sahifasi: {html_url}")
    print(f"  To‘g‘ridan-to‘g‘ri yuklash: {download_url}")
    print(f"  Auto-update manifest: https://github.com/{OWNER}/{REPO}/releases/latest/download/latest.json")


if __name__ == "__main__":
    main()
