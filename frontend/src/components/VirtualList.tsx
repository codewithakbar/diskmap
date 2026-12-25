import { useEffect, useRef, useState, type ReactNode } from "react";

type VirtualListProps<T> = {
  items: T[];
  rowHeight: number;
  overscan?: number;
  className?: string;
  ariaLabel: string;
  getKey: (item: T, index: number) => string;
  renderRow: (item: T, index: number) => ReactNode;
  empty?: ReactNode;
};

export function VirtualList<T>({
  items,
  rowHeight,
  overscan = 8,
  className,
  ariaLabel,
  getKey,
  renderRow,
  empty,
}: VirtualListProps<T>) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(420);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const measure = () => {
      if (el.clientHeight > 0) setViewportHeight(el.clientHeight);
    };
    measure();
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  useEffect(() => {
    const el = hostRef.current;
    if (el && el.scrollTop > items.length * rowHeight) {
      el.scrollTop = 0;
      setScrollTop(0);
    }
  }, [items.length, rowHeight]);

  if (items.length === 0) {
    return <div className={className ? `vlist-empty ${className}` : "vlist-empty"}>{empty}</div>;
  }

  const totalHeight = items.length * rowHeight;
  const startIndex = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
  const visibleCount = Math.ceil(viewportHeight / rowHeight) + overscan * 2;
  const endIndex = Math.min(items.length, startIndex + visibleCount);

  const visibleItems: ReactNode[] = [];
  for (let i = startIndex; i < endIndex; i += 1) {
    const item = items[i];
    visibleItems.push(
      <div
        key={getKey(item, i)}
        className="vlist-item"
        style={{
          transform: `translateY(${i * rowHeight}px)`,
          height: `${rowHeight}px`,
        }}
      >
        {renderRow(item, i)}
      </div>,
    );
  }

  return (
    <div
      ref={hostRef}
      className={className ? `vlist ${className}` : "vlist"}
      role="region"
      aria-label={ariaLabel}
      onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
    >
      <div className="vlist-inner" style={{ height: `${totalHeight}px` }}>
        {visibleItems}
      </div>
    </div>
  );
}
