import { useMemo, useState } from "react";
import {
  buildBreadcrumbs,
  isPermissionError,
  type Child,
  type FolderResponse,
  type ScanResult,
} from "../api";
import {
  ArrowUpIcon,
  ExternalIcon,
  FileIcon,
  FolderIcon,
  LockIcon,
  SearchIcon,
  SortIcon,
  XIcon,
} from "../icons";
import { EmptyState, ErrorState, LoadingRows, PermissionNotice } from "../components/States";
import { Treemap } from "../components/Treemap";
import { VirtualList } from "../components/VirtualList";

type SortField = "size" | "name" | "type";
type SortDir = "asc" | "desc";

type FoldersScreenProps = {
  result: ScanResult | null;
  folder: FolderResponse | null;
  loading: boolean;
  error: string | null;
  isAdmin: boolean;
  running: boolean;
  onStartScan: () => void;
  onOpenFolder: (path: string) => void;
  onGoRoot: () => void;
  onRetryFolder: () => void;
  onOpenExplorer: (path: string) => void;
  onRelaunchAdmin: () => void;
};

export function FoldersScreen({
  result,
  folder,
  loading,
  error,
  isAdmin,
  running,
  onStartScan,
  onOpenFolder,
  onGoRoot,
  onRetryFolder,
  onOpenExplorer,
  onRelaunchAdmin,
}: FoldersScreenProps) {
  const [hoveredPath, setHoveredPath] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [sortField, setSortField] = useState<SortField>("size");
  const [sortDir, setSortDir] = useState<SortDir>("desc");

  const currentPath = folder?.path ?? result?.path ?? "";
  const currentSize = folder?.size ?? result?.size ?? 0;
  const rawRows = folder?.children ?? result?.children ?? [];
  const childTotal = folder?.child_total ?? rawRows.length;

  const breadcrumbs = useMemo(
    () => (result ? buildBreadcrumbs(currentPath, result.path) : []),
    [currentPath, result],
  );

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? rawRows.filter(
          (r) => r.name.toLowerCase().includes(q) || r.path.toLowerCase().includes(q),
        )
      : rawRows;

    const sorted = [...list].sort((a, b) => {
      let cmp = 0;
      if (sortField === "size") cmp = a.size - b.size;
      else if (sortField === "name") cmp = a.name.localeCompare(b.name, "uz");
      else cmp = Number(a.is_dir) - Number(b.is_dir) || a.size - b.size;
      return sortDir === "asc" ? cmp : -cmp;
    });
    return sorted;
  }, [rawRows, query, sortField, sortDir]);

  function toggleSort(field: SortField) {
    if (sortField === field) {
      setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    } else {
      setSortField(field);
      setSortDir(field === "name" ? "asc" : "desc");
    }
  }

  function handleSelectChild(item: Child) {
    if (item.is_dir) {
      setQuery("");
      setHoveredPath(null);
      onOpenFolder(item.path);
    } else {
      onOpenExplorer(item.path);
    }
  }

  if (!result) {
    return (
      <div className="screen">
        <header className="screen-head">
          <div>
            <h1 className="display-title">Papkalar mozaikasi</h1>
            <p className="subtitle">
              Har bir papka bitta koshin — yuzasi hajmga aniq mos keladi.
            </p>
          </div>
        </header>
        <EmptyState
          icon={<FolderIcon size={20} />}
          title="Avval diskni skanerlang"
          description="Skanerlash tugagach, har bir papkaning hajmi koshin mozaikasi va saralanadigan ro‘yxatda ochiladi."
          action={
            <button type="button" className="btn primary" disabled={running} onClick={onStartScan}>
              Skanerlashni boshlash
            </button>
          }
        />
      </div>
    );
  }

  const isRoot =
    !folder ||
    folder.path.replace(/[\\/]+$/, "").toLowerCase() ===
      result.path.replace(/[\\/]+$/, "").toLowerCase();
  const hasFolderPermError = isPermissionError(folder?.error);
  const lockedChildrenCount = rawRows.filter((r) => isPermissionError(r.error)).length;

  return (
    <div className="screen folders-screen">
      <header className="screen-head">
        <div>
          <h1 className="display-title">Papkalar mozaikasi</h1>
          <p className="subtitle">
            Joriy hajm:{" "}
            <strong className="num">{folder ? folder.size_label : result.size_label}</strong>
            {childTotal > rawRows.length
              ? ` · Eng katta ${rawRows.length} tasi ko‘rsatilmoqda (jami ${childTotal} ta)`
              : ` · ${rawRows.length} ta element`}
          </p>
        </div>
        <div className="head-actions">
          {!isRoot ? (
            <button
              type="button"
              className="btn secondary"
              onClick={() => {
                setQuery("");
                if (folder?.parent && folder.parent.toLowerCase() !== currentPath.toLowerCase()) {
                  if (
                    folder.parent.replace(/[\\/]+$/, "").toLowerCase() ===
                    result.path.replace(/[\\/]+$/, "").toLowerCase()
                  ) {
                    onGoRoot();
                  } else {
                    onOpenFolder(folder.parent);
                  }
                } else {
                  onGoRoot();
                }
              }}
            >
              <ArrowUpIcon size={15} />
              Yuqoriga
            </button>
          ) : null}
          <button
            type="button"
            className="btn secondary"
            onClick={() => onOpenExplorer(currentPath)}
          >
            <ExternalIcon size={15} />
            Explorerda ochish
          </button>
        </div>
      </header>

      <nav className="breadcrumb" aria-label="Papka yo‘li">
        {breadcrumbs.map((crumb, idx) => {
          const isLast = idx === breadcrumbs.length - 1;
          return (
            <span key={crumb.path} className="crumb-item">
              {idx > 0 ? <span className="crumb-diamond" aria-hidden="true" /> : null}
              <button
                type="button"
                className={`crumb-btn${isLast ? " is-current" : ""}`}
                aria-current={isLast ? "location" : undefined}
                disabled={isLast}
                onClick={() => {
                  setQuery("");
                  if (idx === 0) onGoRoot();
                  else onOpenFolder(crumb.path);
                }}
              >
                {crumb.label}
              </button>
            </span>
          );
        })}
      </nav>

      {error ? (
        <ErrorState title="Papkani ochib bo‘lmadi" message={error} onRetry={onRetryFolder} />
      ) : null}

      {hasFolderPermError || lockedChildrenCount > 0 ? (
        <PermissionNotice
          title={
            hasFolderPermError
              ? "Bu papkani to‘liq o‘qishga ruxsat yo‘q"
              : `Ichida ${lockedChildrenCount} ta yopiq tizim papkasi bor`
          }
          body="Windows himoyalangan papkalari oddiy rejimda ochilmaydi. Administrator rejimida ularning hajmini ko‘rish mumkin."
          isAdmin={isAdmin}
          onRelaunchAdmin={onRelaunchAdmin}
        />
      ) : null}

      <div className="folders-split">
        <section className="card treemap-card">
          <div className="card-head tight">
            <h2>Koshin mozaikasi</h2>
            <span className="muted tiny">2px ganch chok · Yuzasi hajmga mos</span>
          </div>
          {loading ? (
            <LoadingRows count={6} />
          ) : (
            <Treemap
              items={filteredRows}
              totalSize={currentSize}
              hoveredPath={hoveredPath}
              onHover={setHoveredPath}
              onSelect={handleSelectChild}
            />
          )}
        </section>

        <section className="card list-card">
          <div className="list-toolbar">
            <div className="search-box">
              <SearchIcon size={15} className="search-icon" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Shu papkadan qidirish…"
                aria-label="Joriy papkadan qidirish"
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
          </div>

          <div className="vtable-head folders-cols" role="row">
            <button type="button" className="th-btn" onClick={() => toggleSort("name")}>
              Nomi
              <SortIcon dir={sortField === "name" ? sortDir : null} />
            </button>
            <button type="button" className="th-btn" onClick={() => toggleSort("type")}>
              Turi
              <SortIcon dir={sortField === "type" ? sortDir : null} />
            </button>
            <button type="button" className="th-btn right" onClick={() => toggleSort("size")}>
              Hajm
              <SortIcon dir={sortField === "size" ? sortDir : null} />
            </button>
            <span className="th-static right">Ulush</span>
            <span className="th-static" />
          </div>

          {loading ? (
            <LoadingRows count={8} />
          ) : (
            <VirtualList
              items={filteredRows}
              rowHeight={48}
              className="folders-vlist"
              ariaLabel="Papka ichidagi elementlar ro‘yxati"
              getKey={(item) => item.path}
              empty={
                <EmptyState
                  icon={<FolderIcon size={18} />}
                  title={query ? "Mos element topilmadi" : "Bu papka bo‘sh"}
                  description={
                    query
                      ? "Qidiruv so‘zini o‘zgartirib ko‘ring."
                      : "Ko‘rsatish uchun fayl yoki ichki papka yo‘q."
                  }
                  action={
                    query ? (
                      <button
                        type="button"
                        className="btn secondary sm"
                        onClick={() => setQuery("")}
                      >
                        Qidiruvni tozalash
                      </button>
                    ) : undefined
                  }
                />
              }
              renderRow={(row) => {
                const share = currentSize > 0 ? (row.size / currentSize) * 100 : 0;
                const locked = isPermissionError(row.error);
                const isHovered = hoveredPath === row.path;
                return (
                  <div
                    className={`vrow folders-cols${isHovered ? " is-hovered" : ""}`}
                    onMouseEnter={() => setHoveredPath(row.path)}
                    onMouseLeave={() => setHoveredPath(null)}
                  >
                    <button
                      type="button"
                      className="cell-name"
                      title={row.path}
                      onClick={() => handleSelectChild(row)}
                    >
                      <span className={`item-ico${row.is_dir ? " is-dir" : ""}`}>
                        {row.is_dir ? <FolderIcon size={15} /> : <FileIcon size={15} />}
                      </span>
                      <span className="item-text">
                        <span className="item-title">{row.name}</span>
                        {locked ? (
                          <span className="badge caution sm">
                            <LockIcon size={11} />
                            Ruxsat yo‘q
                          </span>
                        ) : null}
                      </span>
                    </button>
                    <span className="cell-type muted">{row.is_dir ? "Papka" : "Fayl"}</span>
                    <span className="cell-size num">{row.size_label}</span>
                    <span className="cell-pct num muted">
                      {share >= 1
                        ? `${Math.round(share)}%`
                        : share > 0
                          ? `${share.toFixed(1)}%`
                          : "0%"}
                    </span>
                    <span className="cell-act">
                      <button
                        type="button"
                        className="icon-btn"
                        title="Explorerda ochish"
                        aria-label={`${row.name} — Explorerda ochish`}
                        onClick={() => onOpenExplorer(row.path)}
                      >
                        <ExternalIcon size={14} />
                      </button>
                    </span>
                  </div>
                );
              }}
            />
          )}
        </section>
      </div>
    </div>
  );
}
