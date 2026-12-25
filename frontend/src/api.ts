export type Drive = {
  id: string;
  path: string;
  total: number;
  used: number;
  free: number;
  total_label: string;
  used_label: string;
  free_label: string;
  used_pct: number;
};

export type Child = {
  name: string;
  path: string;
  is_dir: boolean;
  size: number;
  size_label: string;
  file_count: number;
  dir_count: number;
  error?: string | null;
  children?: Child[];
  child_total?: number;
};

export type FolderResponse = Child & {
  parent: string;
  children: Child[];
  child_total: number;
};

export type LargeFile = {
  path: string;
  name: string;
  size: number;
  size_label: string;
};

export type Insight = {
  tone: "info" | "warning" | "danger" | "success";
  title: string;
  body: string;
};

export type ScanResult = {
  path: string;
  method: "ntfs-mft" | "parallel-walk" | string;
  elapsed: number;
  size: number;
  size_label: string;
  file_count: number;
  dir_count: number;
  children: Child[];
  large_files: LargeFile[];
  insights: Insight[];
  stats?: Record<string, unknown>;
};

export type Progress = {
  phase: string;
  method: string | null;
  current: string;
  files: number;
  dirs: number;
  bytes: number;
  pct: number;
  elapsed: number;
  message: string;
};

export type ScanStatus = {
  running: boolean;
  progress: Progress;
  error: string | null;
  result: ScanResult | null;
};

export type CleanTarget = {
  id: string;
  title: string;
  path: string;
  risk: "safe" | "caution";
  note: string;
  exists: boolean;
  size: number;
  size_label: string;
  default_checked: boolean;
};

export type CleanItemResult = {
  id: string;
  title?: string;
  ok: boolean;
  deleted?: number;
  deleted_label?: string;
  failed?: number;
  errors?: string[];
  error?: string;
};

export type CleanResponse = {
  deleted: number;
  deleted_label: string;
  elapsed: number;
  results: CleanItemResult[];
};

export type UpdateInfo = {
  ok: boolean;
  current_version: string;
  latest_version: string;
  update_available: boolean;
  notes: string;
  download_url: string;
  sha256: string;
  size: number;
  size_label: string;
  published_at: string;
  page_url: string;
  offline: boolean;
  error: string | null;
};

export type UpdateStatus = {
  phase: "idle" | "checking" | "downloading" | "verifying" | "ready" | "installing" | "error";
  pct: number;
  downloaded: number;
  total: number;
  downloaded_label: string;
  total_label: string;
  ready_path: string | null;
  ready_version: string | null;
  error: string | null;
  info: UpdateInfo | null;
};

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function json<T>(input: RequestInfo, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(input, init);
  } catch {
    throw new ApiError("Ichki xizmat bilan aloqa uzildi. Ilovani qayta ochib ko‘ring.", 0);
  }
  if (!res.ok) {
    const text = await res.text();
    let msg = text || res.statusText || "So‘rovda xatolik yuz berdi";
    try {
      const parsed = JSON.parse(text) as { detail?: string };
      if (parsed && typeof parsed.detail === "string") {
        msg = parsed.detail;
      }
    } catch {
      // plain text error
    }
    throw new ApiError(msg, res.status);
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () =>
    json<{ ok: boolean; name: string; admin: boolean; version?: string }>("/api/health"),
  relaunchAdmin: () =>
    json<{ ok: boolean; admin: boolean }>("/api/relaunch-admin", { method: "POST" }),
  updateCheck: (force = false) =>
    json<UpdateInfo>(`/api/update/check${force ? "?force=true" : ""}`),
  updateStatus: () => json<UpdateStatus>("/api/update/status"),
  updateDownload: () => json<UpdateStatus>("/api/update/download", { method: "POST" }),
  updateInstall: () =>
    json<{ ok: boolean; installing: boolean }>("/api/update/install", { method: "POST" }),
  drives: () => json<{ drives: Drive[] }>("/api/drives"),
  startScan: (path: string) =>
    json<{ ok: boolean; path: string }>("/api/scan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path }),
    }),
  status: () => json<ScanStatus>("/api/scan/status"),
  cancel: () => json<{ ok: boolean }>("/api/scan/cancel", { method: "POST" }),
  folder: (path: string) =>
    json<FolderResponse>(`/api/folder?path=${encodeURIComponent(path)}`),
  cleanupPreview: () => json<{ targets: CleanTarget[] }>("/api/cleanup/preview"),
  cleanup: (ids: string[]) =>
    json<CleanResponse>("/api/cleanup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids }),
    }),
  open: (path: string) =>
    json<{ ok: boolean }>("/api/open", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path }),
    }),
};

export function formatBytes(n: number): string {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = Math.max(0, Number.isFinite(n) ? n : 0);
  for (const unit of units) {
    if (value < 1024 || unit === "TB") {
      return unit === "B" ? `${Math.round(value)} ${unit}` : `${value.toFixed(2)} ${unit}`;
    }
    value /= 1024;
  }
  return `${n} B`;
}

export function formatCount(n: number): string {
  return Math.max(0, Math.round(n)).toLocaleString("ru-RU").replace(/\u00a0/g, " ");
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, seconds);
  if (s < 60) return `${s.toFixed(1)} son`;
  const mins = Math.floor(s / 60);
  const rem = Math.round(s % 60);
  return `${mins} daq ${rem} son`;
}

export function isPermissionError(message?: string | null): boolean {
  if (!message) return false;
  const lower = message.toLowerCase();
  return (
    lower.includes("access is denied") ||
    lower.includes("winerror 5") ||
    lower.includes("permission") ||
    lower.includes("ruxsat") ||
    lower.includes("kod 5")
  );
}

export type FileCategory = "system" | "archive" | "media" | "installer" | "other";

const EXT_GROUPS: Record<Exclude<FileCategory, "other">, Set<string>> = {
  system: new Set(["sys", "dll", "vscdb", "vhdx", "vhd", "dmp", "etl", "wim", "esd", "ost", "pst", "db"]),
  archive: new Set(["zip", "rar", "7z", "tar", "gz", "bz2", "xz", "iso", "cab"]),
  media: new Set(["mp4", "mkv", "avi", "mov", "wmv", "webm", "mp3", "wav", "flac", "png", "jpg", "jpeg", "psd", "raw"]),
  installer: new Set(["exe", "msi", "msix", "appx", "apk", "vsix", "dmg"]),
};

export function getExtension(name: string): string {
  const idx = name.lastIndexOf(".");
  if (idx <= 0 || idx === name.length - 1) return "";
  return name.slice(idx + 1).toLowerCase();
}

export function classifyFile(name: string): FileCategory {
  const ext = getExtension(name);
  if (!ext) return "other";
  for (const [cat, set] of Object.entries(EXT_GROUPS) as [Exclude<FileCategory, "other">, Set<string>][]) {
    if (set.has(ext)) return cat;
  }
  return "other";
}

export const FILE_CATEGORY_LABELS: Record<FileCategory | "all", string> = {
  all: "Barchasi",
  system: "Tizim va baza",
  archive: "Arxivlar",
  media: "Video va media",
  installer: "O‘rnatuvchilar",
  other: "Boshqa",
};

export type BreadcrumbItem = {
  label: string;
  path: string;
};

export function buildBreadcrumbs(currentPath: string, rootPath: string): BreadcrumbItem[] {
  const normRoot = rootPath.replace(/[\\/]+$/, "");
  const normCurrent = currentPath.replace(/[\\/]+$/, "");

  const rootDisplay = normRoot.endsWith(":") ? `${normRoot}\\` : normRoot;
  const items: BreadcrumbItem[] = [{ label: rootDisplay, path: rootDisplay }];

  if (normCurrent.toLowerCase() === normRoot.toLowerCase()) {
    return items;
  }

  let remainder = normCurrent;
  if (normCurrent.toLowerCase().startsWith(normRoot.toLowerCase())) {
    remainder = normCurrent.slice(normRoot.length).replace(/^[\\/]+/, "");
  } else {
    const parts = normCurrent.split(/[\\/]+/).filter(Boolean);
    if (!parts.length) return items;
    const rebuilt: BreadcrumbItem[] = [];
    parts.forEach((part, idx) => {
      const full = idx === 0 && part.endsWith(":") ? `${part}\\` : `${rebuilt[idx - 1].path.replace(/[\\/]+$/, "")}\\${part}`;
      rebuilt.push({ label: idx === 0 && part.endsWith(":") ? `${part}\\` : part, path: full });
    });
    return rebuilt;
  }

  const parts = remainder.split(/[\\/]+/).filter(Boolean);
  let acc = normRoot;
  for (const part of parts) {
    acc = `${acc}\\${part}`;
    items.push({ label: part, path: acc });
  }
  return items;
}
