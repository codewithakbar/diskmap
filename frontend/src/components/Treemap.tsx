import { useEffect, useMemo, useRef, useState } from "react";
import { formatBytes, formatCount, isPermissionError, type Child } from "../api";
import { LockIcon } from "../icons";

type TileItem = {
  id: string;
  name: string;
  path: string;
  size: number;
  sizeLabel: string;
  isDir: boolean;
  fileCount: number;
  error?: string | null;
  isAggregate?: boolean;
  aggregateCount?: number;
  toneIndex: number;
};

type Rect = {
  x: number;
  y: number;
  w: number;
  h: number;
  item: TileItem;
};

function worstAspect(row: { area: number }[], side: number): number {
  if (!row.length || side <= 0) return Infinity;
  let sum = 0;
  let min = Infinity;
  let max = 0;
  for (const r of row) {
    sum += r.area;
    if (r.area < min) min = r.area;
    if (r.area > max) max = r.area;
  }
  if (min <= 0 || sum <= 0) return Infinity;
  const s2 = side * side;
  const sum2 = sum * sum;
  return Math.max((s2 * max) / sum2, sum2 / (s2 * min));
}

function squarify(items: TileItem[], width: number, height: number): Rect[] {
  if (width <= 2 || height <= 2 || items.length === 0) return [];
  const totalSize = items.reduce((s, i) => s + i.size, 0);
  if (totalSize <= 0) return [];

  const totalArea = width * height;
  const nodes = items
    .filter((i) => i.size > 0)
    .map((item) => ({ item, area: (item.size / totalSize) * totalArea }));

  const rects: Rect[] = [];
  let x = 0;
  let y = 0;
  let w = width;
  let h = height;

  let idx = 0;
  while (idx < nodes.length && w > 0.5 && h > 0.5) {
    const horizontalStrip = w >= h;
    const shortSide = horizontalStrip ? h : w;

    const row: typeof nodes = [nodes[idx]];
    let best = worstAspect(row, shortSide);
    idx += 1;

    while (idx < nodes.length) {
      const candidate = [...row, nodes[idx]];
      const aspect = worstAspect(candidate, shortSide);
      if (aspect <= best) {
        row.push(nodes[idx]);
        best = aspect;
        idx += 1;
      } else {
        break;
      }
    }

    const rowArea = row.reduce((s, r) => s + r.area, 0);
    const thickness = shortSide > 0 ? rowArea / shortSide : 0;

    if (horizontalStrip) {
      let cy = y;
      for (const node of row) {
        const rh = thickness > 0 ? node.area / thickness : 0;
        rects.push({ x, y: cy, w: thickness, h: rh, item: node.item });
        cy += rh;
      }
      x += thickness;
      w = Math.max(0, w - thickness);
    } else {
      let cx = x;
      for (const node of row) {
        const rw = thickness > 0 ? node.area / thickness : 0;
        rects.push({ x: cx, y, w: rw, h: thickness, item: node.item });
        cx += rw;
      }
      y += thickness;
      h = Math.max(0, h - thickness);
    }
  }

  return rects;
}

type TreemapProps = {
  items: Child[];
  totalSize: number;
  hoveredPath: string | null;
  onHover: (path: string | null) => void;
  onSelect: (item: Child) => void;
};

/**
 * Koshin Mosaic Treemap:
 * Squarified exact-area tiles separated by a uniform 2px "ganch chok" mortar seam
 * (1px inset on each side of every tile + 1px outer frame = exact 2px seam everywhere).
 */
export function Treemap({
  items,
  totalSize,
  hoveredPath,
  onHover,
  onSelect,
}: TreemapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [box, setBox] = useState({ width: 480, height: 380 });
  const [activeTile, setActiveTile] = useState<TileItem | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      if (el.clientWidth > 0 && el.clientHeight > 0) {
        setBox({ width: el.clientWidth, height: el.clientHeight });
      }
    };
    update();
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(update);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  const prepared = useMemo(() => {
    const nonZero = items.filter((i) => i.size > 0).sort((a, b) => b.size - a.size);
    const sum = nonZero.reduce((s, i) => s + i.size, 0);
    if (sum <= 0) return { tiles: [] as TileItem[], byPath: new Map<string, Child>() };

    const byPath = new Map<string, Child>();
    const main: TileItem[] = [];
    const tiny: Child[] = [];

    nonZero.forEach((child, index) => {
      byPath.set(child.path, child);
      const share = child.size / sum;
      if (main.length < 18 && (share >= 0.012 || main.length < 8)) {
        main.push({
          id: child.path,
          name: child.name,
          path: child.path,
          size: child.size,
          sizeLabel: child.size_label,
          isDir: child.is_dir,
          fileCount: child.file_count,
          error: child.error,
          toneIndex: child.is_dir ? index % 6 : 6,
        });
      } else {
        tiny.push(child);
      }
    });

    if (tiny.length === 1) {
      const only = tiny[0];
      main.push({
        id: only.path,
        name: only.name,
        path: only.path,
        size: only.size,
        sizeLabel: only.size_label,
        isDir: only.is_dir,
        fileCount: only.file_count,
        error: only.error,
        toneIndex: only.is_dir ? 5 : 6,
      });
    } else if (tiny.length > 1) {
      const aggSize = tiny.reduce((s, i) => s + i.size, 0);
      main.push({
        id: "__other__",
        name: `+${tiny.length} ta kichik element`,
        path: "__other__",
        size: aggSize,
        sizeLabel: formatBytes(aggSize),
        isDir: false,
        fileCount: tiny.reduce((s, i) => s + i.file_count, 0),
        isAggregate: true,
        aggregateCount: tiny.length,
        toneIndex: 7,
      });
    }

    return { tiles: main, byPath };
  }, [items]);

  // 2px outer ganch border: layout inside (width - 2) x (height - 2)
  const rects = useMemo(
    () => squarify(prepared.tiles, Math.max(0, box.width - 2), Math.max(0, box.height - 2)),
    [prepared.tiles, box.width, box.height],
  );

  const displayedTile = useMemo(() => {
    if (activeTile) return activeTile;
    if (hoveredPath) {
      return prepared.tiles.find((t) => t.path === hoveredPath) ?? null;
    }
    return null;
  }, [activeTile, hoveredPath, prepared.tiles]);

  const denom = totalSize > 0 ? totalSize : prepared.tiles.reduce((s, i) => s + i.size, 0);

  return (
    <div className="treemap-wrap">
      <div
        ref={containerRef}
        className="treemap-canvas"
        role="group"
        aria-label="Papka hajmlari koshin mozaikasi"
        onMouseLeave={() => {
          setActiveTile(null);
          onHover(null);
        }}
      >
        {rects.length === 0 ? (
          <div className="treemap-empty">
            Bu papkada ko‘rsatish uchun hajmli element topilmadi.
          </div>
        ) : (
          rects.map((rect) => {
            const { item } = rect;
            const pct = denom > 0 ? (item.size / denom) * 100 : 0;
            const isHovered = hoveredPath === item.path;
            // Exact 2px ganch chok between every adjacent pair of tiles
            const tileW = Math.max(0, rect.w - 2);
            const tileH = Math.max(0, rect.h - 2);
            const showName = tileW >= 72 && tileH >= 32;
            const showSize = tileW >= 84 && tileH >= 50;
            const hasPermErr = isPermissionError(item.error);

            const handleActivate = () => {
              if (item.isAggregate) return;
              const child = prepared.byPath.get(item.path);
              if (child) onSelect(child);
            };

            return (
              <button
                key={item.id}
                type="button"
                className={`tm-tile tm-tone-${item.toneIndex}${isHovered ? " is-hovered" : ""}${
                  item.isAggregate ? " is-agg" : ""
                }`}
                style={{
                  left: `${(rect.x + 2).toFixed(2)}px`,
                  top: `${(rect.y + 2).toFixed(2)}px`,
                  width: `${tileW.toFixed(2)}px`,
                  height: `${tileH.toFixed(2)}px`,
                }}
                disabled={item.isAggregate}
                aria-label={`${item.name}, ${item.sizeLabel}, ${pct.toFixed(1)} foiz`}
                onMouseEnter={() => {
                  setActiveTile(item);
                  if (!item.isAggregate) onHover(item.path);
                }}
                onFocus={() => {
                  setActiveTile(item);
                  if (!item.isAggregate) onHover(item.path);
                }}
                onBlur={() => {
                  setActiveTile(null);
                  onHover(null);
                }}
                onClick={handleActivate}
              >
                {showName ? (
                  <span className="tm-label">
                    {hasPermErr ? <LockIcon size={12} className="tm-lock" /> : null}
                    <span className="tm-name">{item.name}</span>
                  </span>
                ) : null}
                {showSize ? (
                  <span className="tm-meta num">
                    {item.sizeLabel} · {pct >= 1 ? `${Math.round(pct)}%` : `${pct.toFixed(1)}%`}
                  </span>
                ) : null}
              </button>
            );
          })
        )}
      </div>

      <div className="treemap-footer" aria-live="polite">
        {displayedTile ? (
          <>
            <span
              className="tm-foot-name"
              title={displayedTile.isAggregate ? displayedTile.name : displayedTile.path}
            >
              {displayedTile.name}
            </span>
            <span className="tm-foot-stats num">
              {displayedTile.sizeLabel}
              {" · "}
              {denom > 0 ? `${((displayedTile.size / denom) * 100).toFixed(1)}%` : "0%"}
              {displayedTile.isDir ? ` · ${formatCount(displayedTile.fileCount)} fayl` : ""}
              {!displayedTile.isAggregate
                ? displayedTile.isDir
                  ? " · Ochish uchun bosing"
                  : " · Explorerda ko‘rish"
                : " · Ro‘yxatdan qarang"}
            </span>
          </>
        ) : (
          <span className="muted">
            Har bir koshin yuzasi hajmga aniq mos. Ichkariga kirish uchun koshinni bosing.
          </span>
        )}
      </div>
    </div>
  );
}
