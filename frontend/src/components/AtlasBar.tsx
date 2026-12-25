import { useId } from "react";

type AtlasBarProps = {
  pct: number;
  label: string;
  size?: "sm" | "md" | "lg";
};

/**
 * Atlas / Adras (abrbandi ikat) woven usage bar.
 * Drawn in pure geometric SVG using restrained Samarkand Koshin pigments
 * (firuza, tilla, pista, anor) with soft stepped ikat edges — no purple or neon gradients.
 */
export function AtlasBar({ pct, label, size = "md" }: AtlasBarProps) {
  const uid = useId().replace(/:/g, "");
  const clamped = Math.max(0, Math.min(100, Number.isFinite(pct) ? pct : 0));
  const tone = clamped >= 92 ? "danger" : clamped >= 85 ? "caution" : "accent";
  const height = size === "sm" ? 7 : size === "lg" ? 13 : 10;

  return (
    <div
      className={`atlas-bar atlas-${size} tone-${tone}`}
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <svg
        className="atlas-svg"
        width="100%"
        height={height}
        viewBox={`0 0 400 ${height}`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          {/* Abrbandi stepped diamond weft tile (soft woven atlas/adras motif) */}
          <pattern
            id={`atlas-pat-${uid}`}
            width="28"
            height={height}
            patternUnits="userSpaceOnUse"
          >
            <rect width="28" height={height} className="atlas-base" />
            {/* Stepped feathered diamond weft — signature adras/ikat rhythm */}
            <polygon
              points={`0,${height / 2} 5,0 13,0 18,${height / 2} 13,${height} 5,${height}`}
              className="atlas-weft-1"
            />
            <polygon
              points={`14,${height / 2} 19,1 24,1 28,${height / 2} 24,${height - 1} 19,${height - 1}`}
              className="atlas-weft-2"
            />
            {/* Fine woven warp hairline */}
            <line x1="0" y1={height / 2} x2="28" y2={height / 2} className="atlas-thread" />
          </pattern>
        </defs>

        {/* Empty mortar/fabric track */}
        <rect x="0" y="0" width="400" height={height} className="atlas-track" />

        {/* Exact percentage filled woven adras band */}
        {clamped > 0 ? (
          <>
            <rect
              x="0"
              y="0"
              width={(clamped / 100) * 400}
              height={height}
              fill={`url(#atlas-pat-${uid})`}
            />
            {/* Crisp gold selvedge seam at the exact used_pct mark */}
            {clamped < 99.5 ? (
              <rect
                x={Math.max(0, (clamped / 100) * 400 - 2)}
                y="0"
                width="2.5"
                height={height}
                className="atlas-selvedge"
              />
            ) : null}
          </>
        ) : null}
      </svg>
    </div>
  );
}
