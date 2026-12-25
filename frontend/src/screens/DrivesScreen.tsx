import { type Drive, type ScanResult } from "../api";
import { AlertTriangleIcon, DriveIcon, LockIcon, RefreshIcon } from "../icons";
import { EmptyState, ErrorState, LoadingCards } from "../components/States";
import { GirihGauge } from "../components/GirihGauge";
import { AtlasBar } from "../components/AtlasBar";

type DrivesScreenProps = {
  drives: Drive[];
  loading: boolean;
  error: string | null;
  selectedPath: string;
  running: boolean;
  scanningPath: string | null;
  result: ScanResult | null;
  isAdmin: boolean;
  onRefresh: () => void;
  onSelect: (path: string) => void;
  onScan: (path: string) => void;
  onOpenSummary: () => void;
  onRelaunchAdmin: () => void;
};

export function DrivesScreen({
  drives,
  loading,
  error,
  selectedPath,
  running,
  scanningPath,
  result,
  isAdmin,
  onRefresh,
  onSelect,
  onScan,
  onOpenSummary,
  onRelaunchAdmin,
}: DrivesScreenProps) {
  const activeDrive =
    drives.find((d) => d.path.toLowerCase() === selectedPath.toLowerCase()) ??
    drives[0] ??
    null;

  const isCritical = activeDrive ? activeDrive.used_pct >= 92 : false;
  const isLow = activeDrive ? activeDrive.used_pct >= 85 && !isCritical : false;
  const isScanningActive = Boolean(
    activeDrive &&
      running &&
      scanningPath?.toLowerCase().startsWith(activeDrive.id.toLowerCase()),
  );
  const activeHasResult = Boolean(
    activeDrive &&
      !running &&
      result?.path.toLowerCase() === activeDrive.path.toLowerCase(),
  );

  return (
    <div className="screen koshin-home">
      <header className="screen-head">
        <div>
          <h1 className="display-title">Disklar devori</h1>
          <p className="subtitle">
            Har bir disk koshin holatida ko‘rinadi — bo‘sh joyni kuzating va skanerlashni boshlang.
          </p>
        </div>
        <div className="head-actions">
          <button type="button" className="btn secondary" onClick={onRefresh} disabled={loading}>
            <RefreshIcon size={15} />
            Yangilash
          </button>
        </div>
      </header>

      {error ? <ErrorState message={error} onRetry={onRefresh} /> : null}

      {!error && loading && drives.length === 0 ? <LoadingCards count={2} /> : null}

      {!error && !loading && drives.length === 0 ? (
        <EmptyState
          icon={<DriveIcon size={20} />}
          title="Disklar topilmadi"
          description="Tizimda o‘qiladigan mahalliy disk aniqlanmadi. Qayta tekshirib ko‘ring."
          action={
            <button type="button" className="btn primary" onClick={onRefresh}>
              Qayta tekshirish
            </button>
          }
        />
      ) : null}

      {activeDrive ? (
        <section
          className={`koshin-hero${isCritical ? " is-critical" : isLow ? " is-low" : ""}`}
          aria-label={`${activeDrive.id} diski ko‘rsatkichi`}
        >
          {/* Restrained geometric border ornament along top frame (<2% area, never behind text) */}
          <div className="koshin-frieze" aria-hidden="true">
            <span className="frieze-diamond" />
            <span className="frieze-rule" />
            <span className="frieze-diamond accent" />
            <span className="frieze-rule" />
            <span className="frieze-diamond" />
          </div>

          <div className="koshin-hero-grid">
            <div className="koshin-hero-star">
              <GirihGauge
                usedPct={activeDrive.used_pct}
                freeLabel={activeDrive.free_label}
                driveId={activeDrive.id}
                size="hero"
              />
            </div>

            <div className="koshin-hero-ledger">
              <div className="hero-ledger-head">
                <div>
                  <span className="eyebrow">Tanlangan disk</span>
                  <div className="hero-drive-row">
                    <h2 className="display-heading">{activeDrive.id} diski</h2>
                    <span className="mono muted hero-path">{activeDrive.path}</span>
                  </div>
                </div>
                <span
                  className={`badge ${
                    isCritical ? "danger" : isLow ? "caution" : "safe"
                  }`}
                >
                  {isCritical
                    ? "Deyarli to‘lgan"
                    : isLow
                      ? "Bo‘sh joy kam"
                      : "Joy yetarli"}
                </span>
              </div>

              <div className="hero-atlas-block">
                <div className="hero-atlas-meta">
                  <span className="muted tiny">Band joy ulushi</span>
                  <span
                    className={`num strong tiny${
                      isCritical ? " text-danger" : isLow ? " text-caution" : ""
                    }`}
                  >
                    {activeDrive.used_pct.toFixed(1)}% band
                  </span>
                </div>
                <AtlasBar
                  pct={activeDrive.used_pct}
                  label={`${activeDrive.id} diski bandligi`}
                  size="lg"
                />
              </div>

              <dl className="hero-stats">
                <div className="hero-stat">
                  <dt>Bo‘sh joy</dt>
                  <dd
                    className={`num${
                      isCritical
                        ? " text-danger"
                        : isLow
                          ? " text-caution"
                          : " text-safe"
                    }`}
                  >
                    {activeDrive.free_label}
                  </dd>
                </div>
                <div className="hero-stat">
                  <dt>Band joy</dt>
                  <dd className="num">{activeDrive.used_label}</dd>
                </div>
                <div className="hero-stat">
                  <dt>Jami hajm</dt>
                  <dd className="num muted-strong">{activeDrive.total_label}</dd>
                </div>
              </dl>

              {isCritical || isLow ? (
                <div className={`inline-alert ${isCritical ? "danger" : "caution"}`}>
                  <AlertTriangleIcon size={15} />
                  <span>
                    {isCritical
                      ? "Disk deyarli to‘lgan. Tizim sekinlashmasligi uchun joy bo‘shating."
                      : "Bo‘sh joy kamayib bormoqda. Nima joy olayotganini skanerlab ko‘ring."}
                  </span>
                </div>
              ) : null}

              <div className="hero-actions">
                <button
                  type="button"
                  className="btn primary"
                  disabled={running}
                  onClick={() => onScan(activeDrive.path)}
                >
                  {isScanningActive
                    ? "Skanerlanmoqda…"
                    : `${activeDrive.id} diskini skanerlash`}
                </button>
                {activeHasResult ? (
                  <button type="button" className="btn secondary" onClick={onOpenSummary}>
                    Xulosani ko‘rish
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {drives.length > 0 ? (
        <section className="koshin-wall" aria-label="Barcha disklar ro‘yxati">
          <div className="wall-head">
            <h2 className="display-sub">Barcha mahalliy disklar</h2>
            <span className="muted tiny num">{drives.length} ta disk</span>
          </div>

          <div className="koshin-ledger">
            {drives.map((d) => {
              const dCrit = d.used_pct >= 92;
              const dLow = d.used_pct >= 85 && !dCrit;
              const isSelected = activeDrive?.path.toLowerCase() === d.path.toLowerCase();
              const isScanningThis =
                running && scanningPath?.toLowerCase().startsWith(d.id.toLowerCase());
              const hasRes = !running && result?.path.toLowerCase() === d.path.toLowerCase();

              return (
                <div
                  key={d.id}
                  className={`koshin-ledger-row${isSelected ? " is-selected" : ""}${
                    dCrit ? " is-critical" : dLow ? " is-low" : ""
                  }`}
                  onClick={() => onSelect(d.path)}
                >
                  <div className="ledger-star">
                    <GirihGauge
                      usedPct={d.used_pct}
                      freeLabel={d.free_label}
                      driveId={d.id}
                      size="compact"
                    />
                  </div>

                  <div className="ledger-id">
                    <div className="ledger-title-line">
                      <strong className="ledger-name">{d.id} diski</strong>
                      <span className="mono muted tiny">{d.path}</span>
                      {dCrit || dLow ? (
                        <span className={`badge sm ${dCrit ? "danger" : "caution"}`}>
                          {dCrit ? "To‘lgan" : "Kam joy"}
                        </span>
                      ) : null}
                    </div>
                    <div className="ledger-bar-wrap">
                      <AtlasBar
                        pct={d.used_pct}
                        label={`${d.id} bandlik chizig‘i`}
                        size="sm"
                      />
                    </div>
                  </div>

                  <dl className="ledger-nums">
                    <div>
                      <dt>Bo‘sh</dt>
                      <dd
                        className={`num${
                          dCrit ? " text-danger" : dLow ? " text-caution" : " text-safe"
                        }`}
                      >
                        {d.free_label}
                      </dd>
                    </div>
                    <div>
                      <dt>Band</dt>
                      <dd className="num">{d.used_label}</dd>
                    </div>
                    <div>
                      <dt>Jami</dt>
                      <dd className="num muted">{d.total_label}</dd>
                    </div>
                  </dl>

                  <div className="ledger-actions">
                    <button
                      type="button"
                      className={`btn sm ${isSelected ? "primary" : "secondary"}`}
                      disabled={running}
                      onClick={(e) => {
                        e.stopPropagation();
                        onScan(d.path);
                      }}
                    >
                      {isScanningThis ? "Skan…" : "Skanerlash"}
                    </button>
                    {hasRes ? (
                      <button
                        type="button"
                        className="btn ghost sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelect(d.path);
                          onOpenSummary();
                        }}
                      >
                        Xulosa
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {!isAdmin ? (
        <div className="callout info koshin-mode-note" role="status">
          <LockIcon size={16} />
          <div className="callout-body">
            <strong>Oddiy rejimda ishlamoqda</strong>
            <span>
              Administrator huquqisiz ayrim himoyalangan tizim papkalari o‘tkazib yuboriladi.
              Administrator rejimi NTFS MFT orqali ancha tezroq ishlaydi.
            </span>
          </div>
          <button type="button" className="btn secondary sm" onClick={onRelaunchAdmin}>
            Admin bilan ochish
          </button>
        </div>
      ) : null}
    </div>
  );
}
