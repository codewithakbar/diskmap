import { useMemo, useState } from "react";
import {
  classifyFile,
  FILE_CATEGORY_LABELS,
  formatBytes,
  getExtension,
  type FileCategory,
  type ScanResult,
} from "../api";
import { ExternalIcon, FileIcon, SearchIcon, SortIcon, XIcon } from "../icons";
import { EmptyState } from "../components/States";
import { VirtualList } from "../components/VirtualList";

type SortKey = "size" | "name" | "path";
type SortDir = "asc" | "desc";

const MIN_SIZES = [
  { label: "Barcha hajmlar", bytes: 0 },
  { label: "≥ 100 MB", bytes: 100 * 1024 ** 2 },
  { label: "≥ 500 MB", bytes: 500 * 1024 ** 2 },
  { label: "≥ 1 GB", bytes: 1024 ** 3 },
];

type LargeFilesScreenProps = {
  result: ScanResult | null;
  running: boolean;
  onStartScan: () => void;
  onOpenExplorer: (path: string) => void;
};

export function LargeFilesScreen({
  result,
  running,
  onStartScan,
  onOpenExplorer,
}: LargeFilesScreenProps) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<FileCategory | "all">("all");
  const [minBytes, setMinBytes] = useState(0);
  const [sortKey, setSortKey] = useState<SortKey>("size");
  const [sortDir, setSortDir] = useState<SortDir>("desc");

  const files = result?.large_files ?? [];

  const categoryCounts = useMemo(() => {
    const counts: Record<FileCategory | "all", number> = {
      all: files.length,
      system: 0,
      archive: 0,
      media: 0,
      installer: 0,
      other: 0,
    };
    for (const f of files) {
      counts[classifyFile(f.name)] += 1;
    }
    return counts;
  }, [files]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = files.filter((f) => {
      if (f.size < minBytes) return false;
      if (category !== "all" && classifyFile(f.name) !== category) return false;
      if (q && !f.name.toLowerCase().includes(q) && !f.path.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });

    rows.sort((a, b) => {
      let cmp = 0;
      if (sortKey === "size") cmp = a.size - b.size;
      else if (sortKey === "name") cmp = a.name.localeCompare(b.name, "uz");
      else cmp = a.path.localeCompare(b.path, "uz");
      return sortDir === "asc" ? cmp : -cmp;
    });
    return rows;
  }, [files, query, category, minBytes, sortKey, sortDir]);

  const filteredTotal = useMemo(
    () => filtered.reduce((s, f) => s + f.size, 0),
    [filtered],
  );
  const maxFileSize = useMemo(
    () => Math.max(1, ...filtered.map((f) => f.size)),
    [filtered],
  );

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    } else {
      setSortKey(key);
      setSortDir(key === "size" ? "desc" : "asc");
    }
  }

  function resetFilters() {
    setQuery("");
    setCategory("all");
    setMinBytes(0);
  }

  if (!result) {
    return (
      <div className="screen">
        <header className="screen-head">
          <div>
            <h1 className="display-title">Katta fayllar</h1>
            <p className="subtitle">
              Diskdagi eng yirik fayllarni toping va Explorerda tekshiring.
            </p>
          </div>
        </header>
        <EmptyState
          icon={<FileIcon size={20} />}
          title="Avval diskni skanerlang"
          description="Skanerlash tugagach, 32 MB dan katta eng yirik fayllar shu yerda ro‘yxatlanadi."
          action={
            <button type="button" className="btn primary" disabled={running} onClick={onStartScan}>
              Skanerlashni boshlash
            </button>
          }
        />
      </div>
    );
  }

  const hasFilters = Boolean(query.trim()) || category !== "all" || minBytes > 0;

  return (
    <div className="screen files-screen">
      <header className="screen-head">
        <div>
          <h1 className="display-title">Katta fayllar</h1>
          <p className="subtitle">
            Ko‘rsatilmoqda: <strong className="num">{filtered.length}</strong> / {files.length} ta
            · Umumiy hajmi: <strong className="num">{formatBytes(filteredTotal)}</strong>
          </p>
        </div>
        <div className="head-actions">
          {hasFilters ? (
            <button type="button" className="btn secondary sm" onClick={resetFilters}>
              Filtrlarni tozalash
            </button>
          ) : null}
        </div>
      </header>

      <section className="card files-card">
        <div className="files-controls">
          <div className="search-box grow">
            <SearchIcon size={15} className="search-icon" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Fayl nomi yoki papka yo‘li bo‘yicha qidirish…"
              aria-label="Katta fayllarni qidirish"
            />
            {query ? (
              <button
                type="button"
                className="clear-btn"
                aria-label="Qidiruvni tozalash"
                onClick={() => setQuery("")}
              >
                <XIcon size={13} />
              </button>
            ) : null}
          </div>

          <label className="select-wrap">
            <span className="sr-only">Minimal hajm</span>
            <select
              value={minBytes}
              onChange={(e) => setMinBytes(Number(e.target.value))}
              aria-label="Minimal hajm filtri"
            >
              {MIN_SIZES.map((opt) => (
                <option key={opt.bytes} value={opt.bytes}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="pill-bar" role="group" aria-label="Fayl turi bo‘yicha filtr">
          {(Object.keys(FILE_CATEGORY_LABELS) as (FileCategory | "all")[]).map((cat) => (
            <button
              key={cat}
              type="button"
              className={`filter-pill${category === cat ? " is-active" : ""}`}
              aria-pressed={category === cat}
              onClick={() => setCategory(cat)}
            >
              <span>{FILE_CATEGORY_LABELS[cat]}</span>
              <span className="pill-count num">{categoryCounts[cat]}</span>
            </button>
          ))}
        </div>

        <div className="vtable-head files-cols" role="row">
          <button type="button" className="th-btn" onClick={() => toggleSort("name")}>
            Fayl va joylashuvi
            <SortIcon dir={sortKey === "name" ? sortDir : null} />
          </button>
          <button type="button" className="th-btn" onClick={() => toggleSort("path")}>
            Tur
            <SortIcon dir={sortKey === "path" ? sortDir : null} />
          </button>
          <button type="button" className="th-btn right" onClick={() => toggleSort("size")}>
            Hajm
            <SortIcon dir={sortKey === "size" ? sortDir : null} />
          </button>
          <span className="th-static right">Harakat</span>
        </div>

        <VirtualList
          items={filtered}
          rowHeight={62}
          className="files-vlist"
          ariaLabel="Katta fayllar ro‘yxati"
          getKey={(f) => f.path}
          empty={
            <EmptyState
              icon={<FileIcon size={18} />}
              title={files.length === 0 ? "Katta fayllar topilmadi" : "Filtrga mos fayl yo‘q"}
              description={
                files.length === 0
                  ? "Bu diskda 32 MB dan katta fayl aniqlanmadi."
                  : "Qidiruv yoki tur filtrini o‘zgartirib ko‘ring."
              }
              action={
                hasFilters ? (
                  <button type="button" className="btn secondary sm" onClick={resetFilters}>
                    Filtrlarni tozalash
                  </button>
                ) : undefined
              }
            />
          }
          renderRow={(f) => {
            const ext = getExtension(f.name);
            const cat = classifyFile(f.name);
            const relWidth = Math.max(4, (f.size / maxFileSize) * 100);
            return (
              <div className="vrow files-cols">
                <div className="file-cell">
                  <span className="ext-tag mono">{ext ? `.${ext}` : "fayl"}</span>
                  <div className="file-meta">
                    <span className="item-title" title={f.name}>
                      {f.name}
                    </span>
                    <span className="mono muted item-path" title={f.path}>
                      {f.path}
                    </span>
                  </div>
                </div>
                <span className="cell-type muted">{FILE_CATEGORY_LABELS[cat]}</span>
                <div className="file-size-cell">
                  <span className="cell-size num">{f.size_label}</span>
                  <span className="micro-track" aria-hidden="true">
                    <span className="micro-fill" style={{ width: `${relWidth}%` }} />
                  </span>
                </div>
                <span className="cell-act">
                  <button
                    type="button"
                    className="btn ghost sm"
                    onClick={() => onOpenExplorer(f.path)}
                  >
                    <ExternalIcon size={14} />
                    Explorerda ochish
                  </button>
                </span>
              </div>
            );
          }}
        />

        <div className="card-foot-note muted tiny">
          Skaner 32 MB dan katta eng yirik 40 ta faylni saqlaydi. DiskMap bu yerdan fayl
          o‘chirmaydi — xohlasangiz Explorerda ochib o‘zingiz qaror qilasiz.
        </div>
      </section>
    </div>
  );
}
