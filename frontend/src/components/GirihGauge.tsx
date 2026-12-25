import { useId, useMemo } from "react";

type Point = [number, number];

/**
 * Exact Rub el Hizb (8-pointed girih star) formed by the union of two
 * concentric squares of half-side `a`: one axis-aligned, one rotated 45°.
 */
function starVertices(cx: number, cy: number, a: number): Point[] {
  const R = a * Math.SQRT2;
  const d = R - a;
  return [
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
}

function toPath(pts: Point[]): string {
  return (
    pts
      .map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(2)} ${y.toFixed(2)}`)
      .join(" ") + " Z"
  );
}

/**
 * Exact closed-form angle (clockwise from 12 o'clock) whose swept area inside
 * an 8-pointed Rub el Hizb star ring equals exactly `pct`% of the total ring area.
 */
function exactAreaAngleDeg(pct: number): number {
  if (pct <= 0) return 0;
  if (pct >= 100) return 360;
  const k = 2 - Math.SQRT2; // 1 - tan(22.5°)
  const sector = Math.floor(pct / 12.5);
  const w = (pct - sector * 12.5) / 12.5; // 0..1 within one 45° sector
  let localDeg: number;
  if (w <= 0.5) {
    const u = w * 2;
    localDeg = 45 - (Math.atan(1 - u * k) * 180) / Math.PI;
  } else {
    const u = (1 - w) * 2;
    localDeg = (Math.atan(1 - u * k) * 180) / Math.PI;
  }
  return sector * 45 + localDeg;
}

/** Build a large clockwise wedge polygon from 12 o'clock to `angleDeg` for clipping. */
function sectorClipPath(cx: number, cy: number, radius: number, angleDeg: number): string {
  if (angleDeg <= 0) return "";
  if (angleDeg >= 360) {
    return `M0 0 H240 V240 H0 Z`;
  }
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  const x = cx + radius * Math.cos(rad);
  const y = cy + radius * Math.sin(rad);
  const largeArc = angleDeg > 180 ? 1 : 0;
  return `M${cx} ${cy} L${cx} ${cy - radius} A${radius} ${radius} 0 ${largeArc} 1 ${x.toFixed(2)} ${y.toFixed(2)} Z`;
}

type GirihGaugeProps = {
  usedPct: number;
  freeLabel: string;
  driveId: string;
  size?: "hero" | "compact";
};

export function GirihGauge({
  usedPct,
  freeLabel,
  driveId,
  size = "hero",
}: GirihGaugeProps) {
  const uid = useId().replace(/:/g, "");
  const clamped = Math.max(0, Math.min(100, Number.isFinite(usedPct) ? usedPct : 0));
  const tone = clamped >= 92 ? "danger" : clamped >= 85 ? "caution" : "accent";
  const isHero = size === "hero";

  const geom = useMemo(() => {
    const cx = 120;
    const cy = 120;
    const outerA = isHero ? 74 : 75;
    const innerA = isHero ? 57 : 54;
    const frameA = outerA + (isHero ? 5.5 : 4.5);

    const outPts = starVertices(cx, cy, outerA);
    const inPts = starVertices(cx, cy, innerA);
    const sanctuaryPts = starVertices(cx, cy, innerA - (isHero ? 3 : 2));

    // Ring polygon using evenodd fill rule (outer star minus inner star)
    const ringPath = `${toPath(outPts)} ${toPath(inPts)}`;

    // 8 radial ganch-chok seams at inner creases + 12 o'clock apex seam
    const seams: [Point, Point][] = [1, 3, 5, 7, 9, 11, 13, 15].map((idx) => [
      inPts[idx],
      outPts[idx],
    ]);

    return {
      cx,
      cy,
      frameA,
      ringPath,
      sanctuaryPath: toPath(sanctuaryPts),
      seams,
      topOuter: outPts[0],
      topInner: inPts[0],
    };
  }, [isHero]);

  const clipD = useMemo(
    () => sectorClipPath(geom.cx, geom.cy, 150, exactAreaAngleDeg(clamped)),
    [geom.cx, geom.cy, clamped],
  );

  const [freeNum, freeUnit] = useMemo(() => {
    const parts = freeLabel.trim().split(/\s+/);
    return parts.length >= 2 ? [parts[0], parts.slice(1).join(" ")] : [freeLabel, ""];
  }, [freeLabel]);

  return (
    <div
      className={`girih-gauge girih-${size} tone-${tone}`}
      role="img"
      aria-label={`${driveId} diski: ${clamped.toFixed(1)}% band, ${freeLabel} bo‘sh joy`}
    >
      <svg viewBox="0 0 240 240" className="girih-svg" aria-hidden="true">
        <defs>
          <clipPath id={`girih-clip-${uid}`}>
            {clipD ? <path d={clipD} /> : null}
          </clipPath>
        </defs>

        {/* Outer geometric construction lines: two 45°-rotated squares (exact girih framing) */}
        <g className="girih-frame">
          <rect
            x={geom.cx - geom.frameA}
            y={geom.cy - geom.frameA}
            width={geom.frameA * 2}
            height={geom.frameA * 2}
          />
          <rect
            x={geom.cx - geom.frameA}
            y={geom.cy - geom.frameA}
            width={geom.frameA * 2}
            height={geom.frameA * 2}
            transform={`rotate(45 ${geom.cx} ${geom.cy})`}
          />
        </g>

        {/* Unglazed base star ring (100% area) */}
        <path d={geom.ringPath} fillRule="evenodd" className="girih-ring-track" />

        {/* Exact area-proportional glazed percentage fill clockwise from 12 o'clock */}
        {clamped > 0 ? (
          <path
            d={geom.ringPath}
            fillRule="evenodd"
            clipPath={`url(#girih-clip-${uid})`}
            className="girih-ring-fill"
          />
        ) : null}

        {/* 8 crisp radial ganch-chok seams + 12 o'clock origin cut */}
        <g className="girih-seams">
          {geom.seams.map(([p1, p2], idx) => (
            <line
              key={idx}
              x1={p1[0].toFixed(2)}
              y1={p1[1].toFixed(2)}
              x2={p2[0].toFixed(2)}
              y2={p2[1].toFixed(2)}
              strokeWidth={isHero ? 2 : 2.6}
            />
          ))}
          {clamped > 0 && clamped < 99.9 ? (
            <line
              x1={geom.topInner[0].toFixed(2)}
              y1={geom.topInner[1].toFixed(2)}
              x2={geom.topOuter[0].toFixed(2)}
              y2={geom.topOuter[1].toFixed(2)}
              strokeWidth={isHero ? 1.6 : 2}
            />
          ) : null}
        </g>

        {/* Subtle gold diamond marker at 12 o'clock apex */}
        {isHero ? (
          <polygon
            className="girih-origin"
            points={`${geom.topOuter[0]},${geom.topOuter[1] - 7} ${geom.topOuter[0] + 3.5},${geom.topOuter[1] - 3.5} ${geom.topOuter[0]},${geom.topOuter[1]} ${geom.topOuter[0] - 3.5},${geom.topOuter[1] - 3.5}`}
          />
        ) : null}

        {/* Solid central sanctuary — zero ornament behind numbers */}
        <path d={geom.sanctuaryPath} className="girih-sanctuary" />
      </svg>

      {isHero ? (
        <div className="girih-center">
          <span className="girih-free-val num">{freeNum}</span>
          {freeUnit ? <span className="girih-free-unit">{freeUnit}</span> : null}
          <span className="girih-free-label">bo‘sh joy</span>
          <span className="girih-used-pill num">{clamped.toFixed(1)}% band</span>
        </div>
      ) : (
        <div className="girih-center-compact">
          <span className="num">{Math.round(clamped)}%</span>
        </div>
      )}
    </div>
  );
}
