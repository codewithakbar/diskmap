import { useMemo } from "react";

type Point = [number, number];

function starPath(cx: number, cy: number, a: number): string {
  const R = a * Math.SQRT2;
  const d = R - a;
  const pts: Point[] = [
    [cx, cy - R],
    [cx + d, cy - a],
    [cx + a, cy - a],
    [cx + a, cy - d],
    [cx + R, cy],
    [cx + a, cy + d],
    [cx + a, cy + a],
    [cx + d, cy + a],
    [cx, cy + R],
    [cx - d, cy + a],
    [cx - a, cy + a],
    [cx - a, cy + d],
    [cx - R, cy],
    [cx - a, cy - d],
    [cx - a, cy - a],
    [cx - d, cy - a],
  ];
  return (
    pts
      .map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(2)} ${y.toFixed(2)}`)
      .join(" ") + " Z"
  );
}

function octagonPath(cx: number, cy: number, r: number): string {
  const pts: Point[] = [];
  for (let i = 0; i < 8; i += 1) {
    const rad = ((i * 45 - 67.5) * Math.PI) / 180;
    pts.push([cx + r * Math.cos(rad), cy + r * Math.sin(rad)]);
  }
  return (
    pts
      .map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(2)} ${y.toFixed(2)}`)
      .join(" ") + " Z"
  );
}

type GirihScanAnimProps = {
  /** Only passed when real determinate progress exists (NTFS MFT); undefined for parallel-walk */
  realPct?: number;
  methodLabel: string;
};

/**
 * Pure geometric SVG girih drafting animation for the Scanning screen.
 * Exact 45°-rotated concentric squares, octagonal lattice, and 8-pointed Rub el Hizb star
 * progressively drawn via SVG stroke-dashoffset — zero glow, zero ornament behind text.
 */
export function GirihScanAnim({ realPct, methodLabel }: GirihScanAnimProps) {
  const geom = useMemo(() => {
    const cx = 110;
    const cy = 110;
    return {
      cx,
      cy,
      outerOct: octagonPath(cx, cy, 98),
      outerStar: starPath(cx, cy, 66),
      innerStar: starPath(cx, cy, 50),
      sanctuary: octagonPath(cx, cy, 42),
    };
  }, []);

  const hasPct = typeof realPct === "number" && realPct > 0 && realPct <= 100;

  return (
    <div
      className="girih-scan-anim"
      role="img"
      aria-label={
        hasPct
          ? `Skanerlash jarayoni: ${realPct}%`
          : `Skanerlash davom etmoqda (${methodLabel})`
      }
    >
      <svg viewBox="0 0 220 220" className="girih-scan-svg" aria-hidden="true">
        {/* Faint static architectural blueprint guide */}
        <path d={geom.outerOct} className="gscan-guide" />
        <rect x="44" y="44" width="132" height="132" className="gscan-guide" />
        <rect
          x="44"
          y="44"
          width="132"
          height="132"
          transform="rotate(45 110 110)"
          className="gscan-guide"
        />

        {/* Animated Layer 1: Outer octagonal girih border (tilla) */}
        <path d={geom.outerOct} pathLength={100} className="gscan-stroke gscan-s1" />

        {/* Animated Layer 2: Axis-aligned & 45°-rotated construction squares (firuza) */}
        <rect
          x="44"
          y="44"
          width="132"
          height="132"
          pathLength={100}
          className="gscan-stroke gscan-s2"
        />
        <rect
          x="44"
          y="44"
          width="132"
          height="132"
          transform="rotate(45 110 110)"
          pathLength={100}
          className="gscan-stroke gscan-s3"
        />

        {/* Animated Layer 3: 8-pointed Rub el Hizb star perimeter (firuza bright) */}
        <path d={geom.outerStar} pathLength={100} className="gscan-stroke gscan-s4" />

        {/* Animated Layer 4: Inner counter-drawn star (tilla) */}
        <path d={geom.innerStar} pathLength={100} className="gscan-stroke gscan-s5" />

        {/* Solid central sanctuary — clean surface for center text */}
        <path d={geom.sanctuary} className="girih-sanctuary" />
      </svg>

      <div className="girih-scan-center">
        {hasPct ? (
          <>
            <strong className="gscan-pct num">{realPct}%</strong>
            <span className="gscan-sub">NTFS MFT</span>
          </>
        ) : (
          <>
            <span className="gscan-diamond" aria-hidden="true" />
            <span className="gscan-sub">Tahlil</span>
          </>
        )}
      </div>
    </div>
  );
}
