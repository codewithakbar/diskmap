import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

const geo = (size: number, props: SVGProps<SVGSVGElement>): SVGProps<SVGSVGElement> => ({
  width: size,
  height: size,
  viewBox: "0 0 20 20",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "square",
  strokeLinejoin: "miter",
  "aria-hidden": true,
  ...props,
});

/** Brand emblem: exact 8-pointed Samarkand koshin star (two 45°-rotated squares) */
export function KoshinLogo({ size = 24, ...p }: IconProps) {
  return (
    <svg {...geo(size, p)} viewBox="0 0 24 24" strokeWidth={1.4}>
      <rect x="5" y="5" width="14" height="14" />
      <rect x="5" y="5" width="14" height="14" transform="rotate(45 12 12)" />
      <rect x="10" y="10" width="4" height="4" transform="rotate(45 12 12)" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Sidebar: Disklar — chamfered octagonal tile with inscribed 45° spindle lozenge */
export function DriveIcon({ size = 18, ...p }: IconProps) {
  return (
    <svg {...geo(size, p)}>
      <polygon points="6.5,2.5 13.5,2.5 17.5,6.5 17.5,13.5 13.5,17.5 6.5,17.5 2.5,13.5 2.5,6.5" />
      <polygon points="10,6 14,10 10,14 6,10" />
      <rect x="9.35" y="9.35" width="1.3" height="1.3" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Sidebar: Xulosa — 2x2 koshin mosaic grid with highlighted diamond tile */
export function SummaryIcon({ size = 18, ...p }: IconProps) {
  return (
    <svg {...geo(size, p)}>
      <rect x="2.5" y="2.5" width="6" height="6" />
      <rect x="11.5" y="2.5" width="6" height="6" />
      <rect x="2.5" y="11.5" width="6" height="6" />
      <polygon points="14.5,11 18,14.5 14.5,18 11,14.5" />
    </svg>
  );
}

/** Sidebar: Papkalar — architectural stepped geometric folder tile */
export function FolderIcon({ size = 18, ...p }: IconProps) {
  return (
    <svg {...geo(size, p)}>
      <polygon points="2.5,4 8,4 10,6.5 17.5,6.5 17.5,16 2.5,16" />
      <line x1="2.5" y1="9.5" x2="17.5" y2="9.5" />
    </svg>
  );
}

/** Sidebar: Katta fayllar — chamfered manuscript plate with proportional bars */
export function FileIcon({ size = 18, ...p }: IconProps) {
  return (
    <svg {...geo(size, p)}>
      <polygon points="4,2.5 12.5,2.5 16,6 16,17.5 4,17.5" />
      <polyline points="12.5,2.5 12.5,6 16,6" />
      <line x1="7" y1="10" x2="13" y2="10" />
      <line x1="7" y1="13.5" x2="11.5" y2="13.5" />
    </svg>
  );
}

/** Sidebar: Tozalash — pointed Samarkand peshtoq arch with 4-point geometric star */
export function CleanIcon({ size = 18, ...p }: IconProps) {
  return (
    <svg {...geo(size, p)}>
      <path d="M3.5 17.5V9.2C3.5 6.3 6.2 3.8 10 2.5C13.8 3.8 16.5 6.3 16.5 9.2V17.5H3.5Z" />
      <polygon points="10,7.2 11.1,10.4 13.8,11.5 11.1,12.6 10,15.3 8.9,12.6 6.2,11.5 8.9,10.4" />
    </svg>
  );
}

export function SearchIcon({ size = 16, ...p }: IconProps) {
  return (
    <svg {...geo(size, p)}>
      <polygon points="6.5,3 11.5,3 14.5,6 14.5,11 11.5,14 6.5,14 3.5,11 3.5,6" />
      <line x1="13.2" y1="13.2" x2="17" y2="17" />
    </svg>
  );
}

export function ExternalIcon({ size = 15, ...p }: IconProps) {
  return (
    <svg {...geo(size, p)}>
      <polyline points="11.5,3.5 16.5,3.5 16.5,8.5" />
      <line x1="9.5" y1="10.5" x2="16.5" y2="3.5" />
      <polyline points="14.5,12 14.5,16.5 3.5,16.5 3.5,5.5 8,5.5" />
    </svg>
  );
}

export function ArrowUpIcon({ size = 15, ...p }: IconProps) {
  return (
    <svg {...geo(size, p)}>
      <line x1="10" y1="16.5" x2="10" y2="4" />
      <polyline points="5.5,8.5 10,4 14.5,8.5" />
    </svg>
  );
}

export function ChevronRightIcon({ size = 14, ...p }: IconProps) {
  return (
    <svg {...geo(size, p)}>
      <polyline points="7.5,5 12.5,10 7.5,15" />
    </svg>
  );
}

export function ShieldIcon({ size = 16, ...p }: IconProps) {
  return (
    <svg {...geo(size, p)}>
      <polygon points="10,2.5 16.5,5.2 16.5,10.5 10,17.5 3.5,10.5 3.5,5.2" />
      <polyline points="7,10 9.2,12.2 13.2,8" />
    </svg>
  );
}

export function AlertTriangleIcon({ size = 16, ...p }: IconProps) {
  return (
    <svg {...geo(size, p)}>
      <polygon points="10,3 17.5,16.5 2.5,16.5" />
      <line x1="10" y1="8" x2="10" y2="11.8" />
      <rect x="9.3" y="13.7" width="1.4" height="1.4" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function AlertCircleIcon({ size = 16, ...p }: IconProps) {
  return (
    <svg {...geo(size, p)}>
      <polygon points="6.8,2.5 13.2,2.5 17.5,6.8 17.5,13.2 13.2,17.5 6.8,17.5 2.5,13.2 2.5,6.8" />
      <line x1="10" y1="6.8" x2="10" y2="11" />
      <rect x="9.3" y="13" width="1.4" height="1.4" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function RefreshIcon({ size = 15, ...p }: IconProps) {
  return (
    <svg {...geo(size, p)}>
      <polyline points="16.5,4 16.5,8.5 12,8.5" />
      <path d="M16.2 8.5A6.7 6.7 0 1 0 14.8 14.6" />
    </svg>
  );
}

export function LockIcon({ size = 15, ...p }: IconProps) {
  return (
    <svg {...geo(size, p)}>
      <rect x="4" y="9" width="12" height="8" />
      <path d="M6.8 9V6.2C6.8 4.4 8.2 3 10 3C11.8 3 13.2 4.4 13.2 6.2V9" />
    </svg>
  );
}

export function SunIcon({ size = 14, ...p }: IconProps) {
  return (
    <svg {...geo(size, p)}>
      <polygon points="10,6.5 13.5,10 10,13.5 6.5,10" />
      <line x1="10" y1="2.5" x2="10" y2="4.2" />
      <line x1="10" y1="15.8" x2="10" y2="17.5" />
      <line x1="2.5" y1="10" x2="4.2" y2="10" />
      <line x1="15.8" y1="10" x2="17.5" y2="10" />
      <line x1="4.7" y1="4.7" x2="5.9" y2="5.9" />
      <line x1="14.1" y1="14.1" x2="15.3" y2="15.3" />
      <line x1="15.3" y1="4.7" x2="14.1" y2="5.9" />
      <line x1="5.9" y1="14.1" x2="4.7" y2="15.3" />
    </svg>
  );
}

export function MoonIcon({ size = 14, ...p }: IconProps) {
  return (
    <svg {...geo(size, p)}>
      <path d="M16.2 11.8A6.5 6.5 0 0 1 8.2 3.8A6.6 6.6 0 1 0 16.2 11.8Z" />
    </svg>
  );
}

export function MonitorIcon({ size = 14, ...p }: IconProps) {
  return (
    <svg {...geo(size, p)}>
      <rect x="2.5" y="3.5" width="15" height="10" />
      <line x1="7" y1="16.5" x2="13" y2="16.5" />
      <line x1="10" y1="13.5" x2="10" y2="16.5" />
    </svg>
  );
}

export function XIcon({ size = 15, ...p }: IconProps) {
  return (
    <svg {...geo(size, p)}>
      <line x1="5" y1="5" x2="15" y2="15" />
      <line x1="15" y1="5" x2="5" y2="15" />
    </svg>
  );
}

export function CheckIcon({ size = 15, ...p }: IconProps) {
  return (
    <svg {...geo(size, p)}>
      <polyline points="4,10.5 8.2,14.5 16,6" />
    </svg>
  );
}

export function SortIcon({ dir, size = 12 }: { dir: "asc" | "desc" | null; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 12 12"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden="true"
    >
      <polyline points="3,4.5 6,1.8 9,4.5" opacity={dir === "asc" ? 1 : 0.35} />
      <polyline points="3,7.5 6,10.2 9,7.5" opacity={dir === "desc" ? 1 : 0.35} />
    </svg>
  );
}
