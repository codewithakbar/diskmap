import { formatBytes, formatCount, formatDuration, type Progress } from "../api";
import { LockIcon } from "../icons";
import { GirihScanAnim } from "../components/GirihScanAnim";
import { AtlasBar } from "../components/AtlasBar";

type ScanningScreenProps = {
  targetPath: string;
  progress: Progress;
  isAdmin: boolean;
  onCancel: () => void;
  onGoCleanup: () => void;
};

export function ScanningScreen({
  targetPath,
  progress,
  isAdmin,
  onCancel,
  onGoCleanup,
}: ScanningScreenProps) {
  const isMft = progress.method === "ntfs-mft";
  const hasRealPct = isMft && progress.pct > 0 && progress.pct <= 100;

  return (
    <div className="screen">
      <header className="screen-head">
        <div>
          <h1 className="display-title">{targetPath} skanerlanmoqda</h1>
          <p className="subtitle">
            {isMft
              ? "Tezkor rejim (NTFS MFT): disk jadvali to‘g‘ridan-to‘g‘ri o‘qilmoqda."
              : "Oddiy rejim: papkalar parallel ko‘rib chiqilmoqda. Tugagach xulosa avtomatik ochiladi."}
          </p>
        </div>
        <div className="head-actions">
          <button type="button" className="btn secondary" onClick={onGoCleanup}>
            Tozalashni ko‘rish
          </button>
          <button type="button" className="btn danger-outline" onClick={onCancel}>
            Bekor qilish
          </button>
        </div>
      </header>

      <section className="koshin-hero koshin-scan-panel" aria-live="polite">
        <div className="koshin-frieze" aria-hidden="true">
          <span className="frieze-diamond" />
          <span className="frieze-rule" />
          <span className="frieze-diamond accent" />
          <span className="frieze-rule" />
          <span className="frieze-diamond" />
        </div>

        <div className="koshin-hero-grid">
          <div className="koshin-hero-star">
            <GirihScanAnim
              realPct={hasRealPct ? progress.pct : undefined}
              methodLabel={isMft ? "NTFS MFT" : "Oddiy rejim"}
            />
          </div>

          <div className="koshin-hero-ledger">
            <div className="scan-top">
              <div className="scan-status-group">
                <span className="pulse-dot" aria-hidden="true" />
                <strong>{progress.message || "Papkalar tekshirilmoqda"}</strong>
              </div>
              <span className="badge neutral">
                {isMft ? "NTFS MFT" : "Oddiy rejim"}
              </span>
            </div>

            {hasRealPct ? (
              <div className="hero-atlas-block">
                <div className="hero-atlas-meta">
                  <span className="num strong tiny">{progress.pct}% bajarildi</span>
                  <span className="num muted tiny">
                    Vaqt: {formatDuration(progress.elapsed)}
                  </span>
                </div>
                <AtlasBar
                  pct={progress.pct}
                  label="NTFS MFT skanerlash jarayoni"
                  size="md"
                />
              </div>
            ) : (
              <div className="hero-atlas-block">
                <div
                  className="meter lg indeterminate"
                  role="progressbar"
                  aria-label="Skanerlash davom etmoqda"
                >
                  <div className="meter-fill" />
                </div>
                <div className="scan-pct-note">
                  <span className="muted tiny">
                    Oddiy rejimda umumiy fayllar soni oldindan ma’lum bo‘lmaydi — soxta foiz
                    ko‘rsatilmaydi.
                  </span>
                  <span className="num muted tiny">
                    Vaqt: {formatDuration(progress.elapsed)}
                  </span>
                </div>
              </div>
            )}

            <dl className="scan-ledger-stats">
              <div className="hero-stat">
                <dt>Topilgan hajm</dt>
                <dd className="num">{formatBytes(progress.bytes)}</dd>
              </div>
              <div className="hero-stat">
                <dt>Fayllar</dt>
                <dd className="num">{formatCount(progress.files)}</dd>
              </div>
              <div className="hero-stat">
                <dt>Papkalar</dt>
                <dd className="num">{formatCount(progress.dirs)}</dd>
              </div>
              <div className="hero-stat">
                <dt>O‘tgan vaqt</dt>
                <dd className="num">{formatDuration(progress.elapsed)}</dd>
              </div>
            </dl>

            <div className="scan-current">
              <span className="eyebrow">Joriy papka</span>
              <div className="mono scan-path" title={progress.current || targetPath}>
                {progress.current || targetPath}
              </div>
            </div>
          </div>
        </div>
      </section>

      {!isAdmin ? (
        <div className="callout info koshin-mode-note">
          <LockIcon size={16} />
          <div className="callout-body">
            <strong>Nega oddiy rejim biroz vaqt oladi?</strong>
            <span>
              Administrator huquqisiz Windows har bir papkani alohida o‘qishga ruxsat beradi.
              Keyingi safar “Admin rejim” orqali NTFS MFT bilan ancha tezroq tekshirishingiz
              mumkin.
            </span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
