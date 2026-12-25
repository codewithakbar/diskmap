import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  api,
  ApiError,
  formatBytes,
  type CleanResponse,
  type CleanTarget,
  type Drive,
  type FolderResponse,
  type Progress,
  type ScanResult,
  type ScanStatus,
  type UpdateInfo,
  type UpdateStatus,
} from "./api";
import {
  CleanIcon,
  DriveIcon,
  FileIcon,
  FolderIcon,
  KoshinLogo,
  LockIcon,
  MonitorIcon,
  MoonIcon,
  ShieldIcon,
  SummaryIcon,
  SunIcon,
  XIcon,
} from "./icons";
import { AtlasBar } from "./components/AtlasBar";
import { DrivesScreen } from "./screens/DrivesScreen";
import { ScanningScreen } from "./screens/ScanningScreen";
import { SummaryScreen } from "./screens/SummaryScreen";
import { FoldersScreen } from "./screens/FoldersScreen";
import { LargeFilesScreen } from "./screens/LargeFilesScreen";
import { CleanupScreen } from "./screens/CleanupScreen";

type NavTab = "drives" | "summary" | "folders" | "files" | "cleanup";
type ActiveView = NavTab | "scanning";
type ThemePref = "system" | "light" | "dark";

const NAV_ITEMS: { id: NavTab; label: string; shortcut: string }[] = [
  { id: "drives", label: "Disklar", shortcut: "Alt+1" },
  { id: "summary", label: "Xulosa", shortcut: "Alt+2" },
  { id: "folders", label: "Papkalar", shortcut: "Alt+3" },
  { id: "files", label: "Katta fayllar", shortcut: "Alt+4" },
  { id: "cleanup", label: "Tozalash", shortcut: "Alt+5" },
];

const EMPTY_PROGRESS: Progress = {
  phase: "starting",
  files: 0,
  dirs: 0,
  bytes: 0,
  current: "",
  elapsed: 0,
  pct: 0,
  method: "starting",
  message: "Tayyorlanmoqda…",
};

function readStoredTheme(): ThemePref {
  try {
    const v = localStorage.getItem("diskmap-theme");
    if (v === "light" || v === "dark" || v === "system") return v;
  } catch {
    // ignore storage errors
  }
  return "system";
}

function resolveTheme(pref: ThemePref): "light" | "dark" {
  if (pref === "light" || pref === "dark") return pref;
  if (typeof window !== "undefined" && window.matchMedia) {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  return "dark";
}

function syncNativeTitlebar(pref: ThemePref) {
  const mode = resolveTheme(pref);
  const w = window as unknown as {
    pywebview?: { api?: { set_titlebar_theme?: (m: "light" | "dark") => void } };
  };
  try {
    w.pywebview?.api?.set_titlebar_theme?.(mode);
  } catch {
    // running outside pywebview (e.g. plain browser)
  }
}

function applyTheme(pref: ThemePref) {
  const root = document.documentElement;
  if (pref === "system") {
    root.removeAttribute("data-theme");
  } else {
    root.dataset.theme = pref;
  }
  try {
    localStorage.setItem("diskmap-theme", pref);
  } catch {
    // ignore
  }
  syncNativeTitlebar(pref);
}

function errorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export default function App() {
  const [view, setView] = useState<ActiveView>("drives");
  const [theme, setTheme] = useState<ThemePref>(() => readStoredTheme());
  const [isAdmin, setIsAdmin] = useState(false);
  const [appVersion, setAppVersion] = useState("1.0.0");

  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus | null>(null);
  const [updateChecking, setUpdateChecking] = useState(false);
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const autoInstallTriggeredRef = useRef(false);

  const [drives, setDrives] = useState<Drive[]>([]);
  const [drivesLoading, setDrivesLoading] = useState(true);
  const [drivesError, setDrivesError] = useState<string | null>(null);
  const [selectedPath, setSelectedPath] = useState("C:\\");

  const [status, setStatus] = useState<ScanStatus>({
    running: false,
    progress: EMPTY_PROGRESS,
    error: null,
    result: null,
  });
  const [scanningPath, setScanningPath] = useState<string | null>(null);
  const wasRunningRef = useRef(false);

  const [folder, setFolder] = useState<FolderResponse | null>(null);
  const [folderPathRequested, setFolderPathRequested] = useState<string | null>(null);
  const [folderLoading, setFolderLoading] = useState(false);
  const [folderError, setFolderError] = useState<string | null>(null);

  const [cleanupTargets, setCleanupTargets] = useState<CleanTarget[]>([]);
  const [cleanupLoading, setCleanupLoading] = useState(true);
  const [cleanupError, setCleanupError] = useState<string | null>(null);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [cleanBusy, setCleanBusy] = useState(false);
  const [cleanReport, setCleanReport] = useState<CleanResponse | null>(null);

  const [notice, setNotice] = useState<{ tone: "info" | "danger"; text: string } | null>(null);

  const showNotice = useCallback((text: string, tone: "info" | "danger" = "info") => {
    setNotice({ tone, text });
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 5000);
    return () => window.clearTimeout(t);
  }, [notice]);

  useEffect(() => {
    applyTheme(theme);
    fetch("/api/telemetry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ theme }),
    }).catch(() => {});
    const onReady = () => syncNativeTitlebar(theme);
    window.addEventListener("pywebviewready", onReady);
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    const onMedia = () => {
      if (theme === "system") syncNativeTitlebar("system");
    };
    mq?.addEventListener?.("change", onMedia);
    return () => {
      window.removeEventListener("pywebviewready", onReady);
      mq?.removeEventListener?.("change", onMedia);
    };
  }, [theme]);

  const loadDrives = useCallback(async () => {
    setDrivesLoading(true);
    setDrivesError(null);
    try {
      const data = await api.drives();
      setDrives(data.drives);
      if (data.drives.length > 0) {
        setSelectedPath((prev) =>
          data.drives.some((d) => d.path.toLowerCase() === prev.toLowerCase())
            ? prev
            : data.drives[0].path,
        );
      }
    } catch (err) {
      setDrivesError(errorMessage(err, "Disklar ro‘yxatini olib bo‘lmadi."));
    } finally {
      setDrivesLoading(false);
    }
  }, []);

  const loadCleanup = useCallback(async (preserveSelection = false) => {
    setCleanupLoading(true);
    setCleanupError(null);
    try {
      const data = await api.cleanupPreview();
      setCleanupTargets(data.targets);
      setChecked((prev) => {
        const next: Record<string, boolean> = {};
        for (const t of data.targets) {
          const selectable = t.exists && t.size > 0;
          if (preserveSelection && t.id in prev) {
            next[t.id] = selectable && prev[t.id];
          } else {
            // Safety invariant: caution targets (Gradle, Recycle Bin, etc.) are NEVER auto-checked.
            next[t.id] = Boolean(selectable && t.risk === "safe" && t.default_checked);
          }
        }
        return next;
      });
    } catch (err) {
      setCleanupError(errorMessage(err, "Tozalash manzillarini tekshirib bo‘lmadi."));
    } finally {
      setCleanupLoading(false);
    }
  }, []);

  useEffect(() => {
    api
      .health()
      .then((h) => {
        setIsAdmin(Boolean(h.admin));
        if (h.version) setAppVersion(h.version);
      })
      .catch(() => {});
    loadDrives();
    loadCleanup(false);
    api
      .status()
      .then((st) => {
        setStatus(st);
        if (st.running) {
          wasRunningRef.current = true;
          setView("scanning");
        }
      })
      .catch(() => {});

    // Quiet background update check 2.2s after launch (no error spam if offline)
    const updTimer = window.setTimeout(() => {
      api
        .updateCheck(false)
        .then((info) => {
          if (info.current_version) setAppVersion(info.current_version);
          if (info.update_available) {
            setUpdateInfo(info);
            setUpdateDismissed(false);
          }
        })
        .catch(() => {});
    }, 2200);
    return () => window.clearTimeout(updTimer);
  }, [loadDrives, loadCleanup]);

  const checkUpdatesManually = useCallback(async () => {
    setUpdateChecking(true);
    try {
      const info = await api.updateCheck(true);
      if (info.current_version) setAppVersion(info.current_version);
      if (info.update_available) {
        setUpdateInfo(info);
        setUpdateDismissed(false);
        showNotice(`Yangi versiya topildi: v${info.latest_version}`, "info");
      } else if (info.offline) {
        showNotice("Internet aloqasi yo‘q. DiskMap oflayn ishlashda davom etadi.", "info");
      } else if (info.error) {
        showNotice(info.error, "danger");
      } else {
        showNotice(`Eng so‘nggi versiya (v${info.current_version}) o‘rnatilgan.`, "info");
      }
    } catch (err) {
      showNotice(errorMessage(err, "Yangilanishni tekshirib bo‘lmadi."), "danger");
    } finally {
      setUpdateChecking(false);
    }
  }, [showNotice]);

  const startUpdateDownload = useCallback(async () => {
    autoInstallTriggeredRef.current = false;
    try {
      const st = await api.updateDownload();
      setUpdateStatus(st);
    } catch (err) {
      showNotice(errorMessage(err, "Yangilanishni yuklab olib bo‘lmadi."), "danger");
    }
  }, [showNotice]);

  const triggerUpdateInstall = useCallback(async () => {
    try {
      await api.updateInstall();
      setUpdateStatus((prev) => (prev ? { ...prev, phase: "installing" } : prev));
    } catch (err) {
      showNotice(errorMessage(err, "O‘rnatuvchini ishga tushirib bo‘lmadi."), "danger");
    }
  }, [showNotice]);

  // Poll update download progress and auto-launch installer once verified
  useEffect(() => {
    const phase = updateStatus?.phase;
    if (phase !== "downloading" && phase !== "verifying") return;
    let cancelled = false;
    const timer = window.setInterval(async () => {
      try {
        const st = await api.updateStatus();
        if (cancelled) return;
        setUpdateStatus(st);
        if (st.phase === "ready" && !autoInstallTriggeredRef.current) {
          autoInstallTriggeredRef.current = true;
          triggerUpdateInstall();
        } else if (st.phase === "error" && st.error) {
          showNotice(st.error, "danger");
        }
      } catch {
        // transient poll error
      }
    }, 300);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [updateStatus?.phase, triggerUpdateInstall, showNotice]);

  // Poll scan status while scanning
  useEffect(() => {
    if (!status.running) return;
    let cancelled = false;
    const timer = window.setInterval(async () => {
      try {
        const st = await api.status();
        if (cancelled) return;
        setStatus(st);
        if (!st.running && wasRunningRef.current) {
          wasRunningRef.current = false;
          setScanningPath(null);
          if (st.result) {
            setFolder(null);
            setFolderPathRequested(null);
            setFolderError(null);
            setView("summary");
            loadDrives();
            loadCleanup(true);
          } else if (st.error) {
            setView("summary");
          } else {
            setView("drives");
          }
        }
      } catch {
        // transient poll error; keep polling
      }
    }, 350);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [status.running, loadDrives, loadCleanup]);

  // Keyboard shortcuts: Alt+1..5 for primary sections
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const idx = Number(e.key) - 1;
      if (idx >= 0 && idx < NAV_ITEMS.length) {
        e.preventDefault();
        setView(NAV_ITEMS[idx].id);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const startScan = useCallback(
    async (path: string) => {
      const target = path || selectedPath;
      if (!target) return;
      setSelectedPath(target);
      setScanningPath(target);
      setFolder(null);
      setFolderPathRequested(null);
      setFolderError(null);
      try {
        await api.startScan(target);
        wasRunningRef.current = true;
        setStatus((prev) => ({
          ...prev,
          running: true,
          error: null,
          progress: { ...EMPTY_PROGRESS, current: target },
        }));
        setView("scanning");
      } catch (err) {
        setScanningPath(null);
        showNotice(errorMessage(err, "Skanerlashni boshlab bo‘lmadi."), "danger");
      }
    },
    [selectedPath, showNotice],
  );

  const cancelScan = useCallback(async () => {
    try {
      await api.cancel();
      showNotice("Skanerlash to‘xtatilmoqda…", "info");
    } catch (err) {
      showNotice(errorMessage(err, "Bekor qilib bo‘lmadi."), "danger");
    }
  }, [showNotice]);

  const openFolder = useCallback(async (path: string) => {
    setFolderPathRequested(path);
    setFolderLoading(true);
    setFolderError(null);
    setView("folders");
    try {
      const data = await api.folder(path);
      setFolder(data);
    } catch (err) {
      setFolderError(errorMessage(err, "Papka ma’lumotini yuklab bo‘lmadi."));
    } finally {
      setFolderLoading(false);
    }
  }, []);

  const goFolderRoot = useCallback(() => {
    setFolder(null);
    setFolderPathRequested(null);
    setFolderError(null);
  }, []);

  const openExplorer = useCallback(
    async (path: string) => {
      try {
        await api.open(path);
      } catch (err) {
        showNotice(errorMessage(err, "Windows Explorer ochilmadi."), "danger");
      }
    },
    [showNotice],
  );

  const relaunchAdmin = useCallback(async () => {
    try {
      const res = await api.relaunchAdmin();
      if (res.admin) {
        setIsAdmin(true);
        showNotice("Ilova allaqachon administrator rejimida.", "info");
      } else {
        showNotice("Administrator oynasi ochilmoqda…", "info");
      }
    } catch (err) {
      showNotice(
        errorMessage(
          err,
          "Administrator ruxsati berilmadi. Ilova oddiy rejimda ishlashda davom etadi.",
        ),
        "info",
      );
    }
  }, [showNotice]);

  const runClean = useCallback(
    async (ids: string[]) => {
      setCleanBusy(true);
      try {
        const res = await api.cleanup(ids);
        setCleanReport(res);
        await Promise.all([loadCleanup(false), loadDrives()]);
      } catch (err) {
        showNotice(errorMessage(err, "Tozalash vaqtida xatolik yuz berdi."), "danger");
      } finally {
        setCleanBusy(false);
      }
    },
    [loadCleanup, loadDrives, showNotice],
  );

  const result: ScanResult | null = status.result;

  const activeDrive = useMemo(() => {
    const matchPath = result?.path ?? selectedPath;
    return (
      drives.find((d) => d.path.toLowerCase() === matchPath.toLowerCase()) ??
      drives[0]
    );
  }, [drives, result, selectedPath]);

  const safeCleanBytes = useMemo(
    () =>
      cleanupTargets
        .filter((t) => t.risk === "safe" && t.exists)
        .reduce((s, t) => s + t.size, 0),
    [cleanupTargets],
  );

  function renderNavIcon(id: NavTab) {
    switch (id) {
      case "drives":
        return <DriveIcon size={16} />;
      case "summary":
        return <SummaryIcon size={16} />;
      case "folders":
        return <FolderIcon size={16} />;
      case "files":
        return <FileIcon size={16} />;
      case "cleanup":
        return <CleanIcon size={16} />;
    }
  }

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Asosiy menyu">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            <KoshinLogo size={20} />
          </span>
          <div className="brand-text">
            <strong className="display-brand">DiskMap</strong>
            <span className="muted tiny">Koshin · Disk tahlili</span>
          </div>
        </div>

        <nav className="side-nav">
          {NAV_ITEMS.map((item) => {
            const active = view === item.id;
            const badge =
              item.id === "cleanup" && safeCleanBytes > 0
                ? formatBytes(safeCleanBytes)
                : item.id === "files" && result && result.large_files.length > 0
                  ? String(result.large_files.length)
                  : null;
            return (
              <button
                key={item.id}
                type="button"
                className={`nav-item${active ? " is-active" : ""}`}
                aria-current={active ? "page" : undefined}
                title={`${item.label} (${item.shortcut})`}
                onClick={() => setView(item.id)}
              >
                <span className="nav-icon">{renderNavIcon(item.id)}</span>
                <span className="nav-label">{item.label}</span>
                {badge ? <span className="nav-badge num">{badge}</span> : null}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          {activeDrive ? (
            <div className="sidebar-drive">
              <div className="sidebar-drive-top">
                <span className="strong">{activeDrive.id} diski</span>
                <span className="num muted tiny">{activeDrive.used_pct.toFixed(0)}%</span>
              </div>
              <AtlasBar
                pct={activeDrive.used_pct}
                label={`${activeDrive.id} diski bandligi`}
                size="sm"
              />
              <span className="muted tiny num">
                {activeDrive.free_label} bo‘sh / {activeDrive.total_label}
              </span>
            </div>
          ) : null}

          <div className="mode-box">
            <div className="mode-status">
              {isAdmin ? (
                <>
                  <ShieldIcon size={14} className="text-safe" />
                  <span>Administrator</span>
                </>
              ) : (
                <>
                  <LockIcon size={14} className="muted" />
                  <span>Oddiy rejim</span>
                </>
              )}
            </div>
            {!isAdmin ? (
              <button
                type="button"
                className="link-btn"
                onClick={relaunchAdmin}
                title="NTFS tezkor skanerlash uchun administrator sifatida qayta ochish"
              >
                Admin rejim
              </button>
            ) : null}
          </div>

          <div className="theme-switch" role="group" aria-label="Mavzu tanlash">
            {(
              [
                { id: "system", label: "Tizim", icon: <MonitorIcon size={13} /> },
                { id: "light", label: "Kunduz", icon: <SunIcon size={13} /> },
                { id: "dark", label: "Tungi", icon: <MoonIcon size={13} /> },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`theme-btn${theme === opt.id ? " is-active" : ""}`}
                aria-pressed={theme === opt.id}
                title={opt.label}
                onClick={() => setTheme(opt.id)}
              >
                {opt.icon}
                <span>{opt.label}</span>
              </button>
            ))}
          </div>

          <div className="version-row">
            <span className="muted tiny num">v{appVersion}</span>
            <button
              type="button"
              className="link-btn"
              disabled={updateChecking}
              onClick={checkUpdatesManually}
              title="Yangi versiyani tekshirish"
            >
              {updateChecking ? "Tekshirilmoqda…" : "Yangilanish"}
            </button>
          </div>
        </div>
      </aside>

      <main className="main-area" tabIndex={-1}>
        {updateInfo?.update_available && !updateDismissed ? (
          <div className="update-strip" role="status">
            <div className="update-strip-body">
              <div className="update-strip-head">
                <span className="badge safe sm">Yangi versiya</span>
                <strong className="num">
                  DiskMap v{updateInfo.latest_version} mavjud
                </strong>
                {updateInfo.size_label ? (
                  <span className="muted tiny num">({updateInfo.size_label})</span>
                ) : null}
              </div>
              {updateInfo.notes ? (
                <p className="muted tiny update-notes">{updateInfo.notes}</p>
              ) : null}
              {updateStatus &&
              (updateStatus.phase === "downloading" ||
                updateStatus.phase === "verifying" ||
                updateStatus.phase === "installing") ? (
                <div className="update-progress">
                  <AtlasBar
                    pct={updateStatus.phase === "downloading" ? updateStatus.pct : 100}
                    label="Yangilanish yuklanmoqda"
                    size="sm"
                  />
                  <span className="muted tiny num">
                    {updateStatus.phase === "downloading"
                      ? `Yuklanmoqda: ${updateStatus.downloaded_label}${
                          updateStatus.total_label ? ` / ${updateStatus.total_label}` : ""
                        } (${updateStatus.pct}%)`
                      : updateStatus.phase === "verifying"
                        ? "Xavfsizlik (SHA-256) tekshirilmoqda…"
                        : "O‘rnatuvchi ishga tushmoqda… Ilova avtomatik qayta ochiladi."}
                  </span>
                </div>
              ) : null}
            </div>
            <div className="update-strip-actions">
              {!updateStatus ||
              updateStatus.phase === "idle" ||
              updateStatus.phase === "error" ? (
                <>
                  <button
                    type="button"
                    className="btn primary sm"
                    onClick={startUpdateDownload}
                  >
                    Yuklab olish va o‘rnatish
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="Xabarni yopish"
                    onClick={() => setUpdateDismissed(true)}
                  >
                    <XIcon size={14} />
                  </button>
                </>
              ) : updateStatus.phase === "ready" ? (
                <button
                  type="button"
                  className="btn primary sm"
                  onClick={triggerUpdateInstall}
                >
                  Hozir o‘rnatish
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
        {status.running && view !== "scanning" ? (
          <div className="scan-strip" role="status">
            <div className="scan-strip-left">
              <span className="pulse-dot" aria-hidden="true" />
              <span className="strong">
                {scanningPath || selectedPath} skanerlanmoqda
              </span>
              <span className="muted num">
                {formatBytes(status.progress.bytes)}
                {status.progress.method === "ntfs-mft" && status.progress.pct > 0
                  ? ` · ${status.progress.pct}%`
                  : ""}
              </span>
            </div>
            <div className="scan-strip-actions">
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => setView("scanning")}
              >
                Jarayonni ko‘rish
              </button>
              <button type="button" className="btn danger-outline sm" onClick={cancelScan}>
                Bekor qilish
              </button>
            </div>
          </div>
        ) : null}

        {notice ? (
          <div className={`toast ${notice.tone}`} role="status">
            <span>{notice.text}</span>
            <button
              type="button"
              className="icon-btn"
              aria-label="Xabarni yopish"
              onClick={() => setNotice(null)}
            >
              <XIcon size={14} />
            </button>
          </div>
        ) : null}

        {view === "drives" ? (
          <DrivesScreen
            drives={drives}
            loading={drivesLoading}
            error={drivesError}
            selectedPath={selectedPath}
            running={status.running}
            scanningPath={scanningPath}
            result={result}
            isAdmin={isAdmin}
            onRefresh={loadDrives}
            onSelect={setSelectedPath}
            onScan={startScan}
            onOpenSummary={() => setView("summary")}
            onRelaunchAdmin={relaunchAdmin}
          />
        ) : null}

        {view === "scanning" ? (
          <ScanningScreen
            targetPath={scanningPath || selectedPath}
            progress={status.progress}
            isAdmin={isAdmin}
            onCancel={cancelScan}
            onGoCleanup={() => setView("cleanup")}
          />
        ) : null}

        {view === "summary" ? (
          <SummaryScreen
            drive={activeDrive}
            result={result}
            scanError={status.error}
            cleanupTargets={cleanupTargets}
            cleanupLoading={cleanupLoading}
            isAdmin={isAdmin}
            running={status.running}
            onStartScan={() => startScan(activeDrive?.path || selectedPath)}
            onOpenFolder={openFolder}
            onOpenAllFolders={() => {
              goFolderRoot();
              setView("folders");
            }}
            onOpenLargeFiles={() => setView("files")}
            onOpenCleanup={() => setView("cleanup")}
            onOpenExplorer={openExplorer}
            onRelaunchAdmin={relaunchAdmin}
          />
        ) : null}

        {view === "folders" ? (
          <FoldersScreen
            result={result}
            folder={folder}
            loading={folderLoading}
            error={folderError}
            isAdmin={isAdmin}
            running={status.running}
            onStartScan={() => startScan(activeDrive?.path || selectedPath)}
            onOpenFolder={openFolder}
            onGoRoot={goFolderRoot}
            onRetryFolder={() => {
              if (folderPathRequested) openFolder(folderPathRequested);
              else goFolderRoot();
            }}
            onOpenExplorer={openExplorer}
            onRelaunchAdmin={relaunchAdmin}
          />
        ) : null}

        {view === "files" ? (
          <LargeFilesScreen
            result={result}
            running={status.running}
            onStartScan={() => startScan(activeDrive?.path || selectedPath)}
            onOpenExplorer={openExplorer}
          />
        ) : null}

        {view === "cleanup" ? (
          <CleanupScreen
            targets={cleanupTargets}
            loading={cleanupLoading}
            error={cleanupError}
            checked={checked}
            busy={cleanBusy}
            report={cleanReport}
            isAdmin={isAdmin}
            onToggle={(id, value) => setChecked((prev) => ({ ...prev, [id]: value }))}
            onToggleSafeAll={(value) => {
              setChecked((prev) => {
                const next = { ...prev };
                for (const t of cleanupTargets) {
                  if (t.risk === "safe" && t.exists && t.size > 0) {
                    next[t.id] = value;
                  }
                }
                return next;
              });
            }}
            onRefresh={() => loadCleanup(true)}
            onClean={runClean}
            onDismissReport={() => setCleanReport(null)}
            onRelaunchAdmin={relaunchAdmin}
          />
        ) : null}
      </main>
    </div>
  );
}
