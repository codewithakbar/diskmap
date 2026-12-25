import { useMemo, useState } from "react";
import {
  formatBytes,
  formatDuration,
  type CleanResponse,
  type CleanTarget,
} from "../api";
import {
  AlertTriangleIcon,
  CheckIcon,
  CleanIcon,
  LockIcon,
  RefreshIcon,
  ShieldIcon,
} from "../icons";
import { ConfirmModal } from "../components/ConfirmModal";
import { EmptyState, ErrorState, LoadingRows } from "../components/States";

type CleanupScreenProps = {
  targets: CleanTarget[];
  loading: boolean;
  error: string | null;
  checked: Record<string, boolean>;
  busy: boolean;
  report: CleanResponse | null;
  isAdmin: boolean;
  onToggle: (id: string, value: boolean) => void;
  onToggleSafeAll: (value: boolean) => void;
  onRefresh: () => void;
  onClean: (ids: string[]) => Promise<void>;
  onDismissReport: () => void;
  onRelaunchAdmin: () => void;
};

export function CleanupScreen({
  targets,
  loading,
  error,
  checked,
  busy,
  report,
  isAdmin,
  onToggle,
  onToggleSafeAll,
  onRefresh,
  onClean,
  onDismissReport,
  onRelaunchAdmin,
}: CleanupScreenProps) {
  const [confirmOpen, setConfirmOpen] = useState(false);

  const safeTargets = useMemo(() => targets.filter((t) => t.risk === "safe"), [targets]);
  const cautionTargets = useMemo(() => targets.filter((t) => t.risk === "caution"), [targets]);

  const selectedTargets = useMemo(
    () => targets.filter((t) => checked[t.id] && t.exists && t.size > 0),
    [targets, checked],
  );
  const selectedSize = useMemo(
    () => selectedTargets.reduce((sum, t) => sum + t.size, 0),
    [selectedTargets],
  );

  const selectableSafe = useMemo(
    () => safeTargets.filter((t) => t.exists && t.size > 0),
    [safeTargets],
  );
  const allSafeSelected =
    selectableSafe.length > 0 && selectableSafe.every((t) => Boolean(checked[t.id]));

  const totalAvailable = useMemo(
    () => targets.filter((t) => t.exists).reduce((sum, t) => sum + t.size, 0),
    [targets],
  );

  async function handleConfirm() {
    const ids = selectedTargets.map((t) => t.id);
    if (!ids.length) {
      setConfirmOpen(false);
      return;
    }
    await onClean(ids);
    setConfirmOpen(false);
  }

  return (
    <div className="screen">
      <header className="screen-head">
        <div>
          <h1 className="display-title">Tozalash ravoqlari</h1>
          <p className="subtitle">
            Faqat oldindan belgilangan kesh va vaqtinchalik fayllar. O‘chirishdan oldin doim
            tasdiq so‘raladi.
          </p>
        </div>
        <div className="head-actions">
          <button
            type="button"
            className="btn secondary"
            disabled={loading || busy}
            onClick={onRefresh}
          >
            <RefreshIcon size={15} />
            Qayta hisoblash
          </button>
        </div>
      </header>

      <div className="callout safe">
        <ShieldIcon size={16} />
        <div className="callout-body">
          <strong>Shaxsiy fayllaringiz himoyalangan</strong>
          <span>
            Hujjatlar, Desktop, Downloads, o‘rnatilgan dasturlar va Cursor suhbatlar bazasiga
            tegilmaydi.
          </span>
        </div>
      </div>

      {!isAdmin ? (
        <div className="callout info koshin-mode-note">
          <LockIcon size={16} />
          <div className="callout-body">
            <strong>Oddiy rejim</strong>
            <span>
              Windows Temp kabi tizim papkalari administrator huquqisiz 0 B ko‘rinishi yoki
              to‘liq tozalanmasligi mumkin.
            </span>
          </div>
          <button type="button" className="btn secondary sm" onClick={onRelaunchAdmin}>
            Admin bilan ochish
          </button>
        </div>
      ) : null}

      {report ? (
        <section className="card report-card" aria-live="polite">
          <div className="card-head">
            <div className="report-title">
              <span className="report-badge">
                <CheckIcon size={15} />
              </span>
              <div>
                <h2>Tozalash natijasi: {report.deleted_label} bo‘shatildi</h2>
                <p className="muted tiny">
                  Sarflangan vaqt: {formatDuration(report.elapsed)} · {report.results.length} ta
                  manzil tekshirildi
                </p>
              </div>
            </div>
            <button type="button" className="btn ghost sm" onClick={onDismissReport}>
              Yopish
            </button>
          </div>

          <ul className="report-list">
            {report.results.map((item) => {
              const skipped = item.failed ?? 0;
              return (
                <li key={item.id} className="report-row">
                  <div className="report-row-main">
                    <div>
                      <strong>{item.title || item.id}</strong>
                      {item.error ? (
                        <div className="text-danger tiny">{item.error}</div>
                      ) : skipped > 0 ? (
                        <div className="muted tiny">
                          {skipped} ta band yoki ruxsatsiz element o‘tkazib yuborildi
                        </div>
                      ) : (
                        <div className="muted tiny">Muvaffaqiyatli tozalandi</div>
                      )}
                    </div>
                    <div className="report-row-right">
                      <span className="num strong">{item.deleted_label ?? "0 B"}</span>
                      <span
                        className={`badge ${
                          item.error ? "danger" : skipped > 0 ? "caution" : "safe"
                        }`}
                      >
                        {item.error ? "Xato" : skipped > 0 ? "Qisman" : "Tozalandi"}
                      </span>
                    </div>
                  </div>
                  {item.errors && item.errors.length > 0 ? (
                    <details className="report-details">
                      <summary className="tiny muted">
                        O‘tkazib yuborilgan fayllarni ko‘rish ({item.errors.length})
                      </summary>
                      <ul className="mono tiny muted">
                        {item.errors.map((errPath) => (
                          <li key={errPath}>{errPath}</li>
                        ))}
                      </ul>
                    </details>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {error ? <ErrorState message={error} onRetry={onRefresh} /> : null}

      {!error && loading && targets.length === 0 ? (
        <section className="card">
          <div className="card-head tight">
            <div>
              <h2>Kesh va Temp papkalari hisoblanmoqda…</h2>
              <p className="muted tiny">
                Gradle kabi yirik kesh papkalari bo‘lsa, bir necha soniya olishi mumkin.
              </p>
            </div>
          </div>
          <LoadingRows count={7} />
        </section>
      ) : null}

      {!error && !loading && targets.length > 0 && totalAvailable === 0 ? (
        <EmptyState
          icon={<CleanIcon size={20} />}
          title="Tozalashga hojat yo‘q"
          description="Barcha kesh va vaqtinchalik papkalar hozir bo‘sh."
          action={
            <button type="button" className="btn secondary" onClick={onRefresh}>
              Qayta tekshirish
            </button>
          }
        />
      ) : null}

      {targets.length > 0 ? (
        <>
          <div className="clean-summary-bar card">
            <div className="clean-summary-info">
              <span className="eyebrow">Tanlangan hajm</span>
              <strong className="clean-total num">{formatBytes(selectedSize)}</strong>
              <span className="muted tiny">{selectedTargets.length} ta ravoq tanlangan</span>
            </div>
            <button
              type="button"
              className="btn danger"
              disabled={busy || selectedTargets.length === 0}
              onClick={() => setConfirmOpen(true)}
            >
              {busy
                ? "Tozalanmoqda…"
                : selectedTargets.length > 0
                  ? `Tanlanganlarni tozalash (${formatBytes(selectedSize)})`
                  : "Tozalash uchun manzil tanlang"}
            </button>
          </div>

          <section className="peshtoq-section" aria-labelledby="safe-group-title">
            <div className="peshtoq-section-head">
              <div className="group-title">
                <span className="dot safe" aria-hidden="true" />
                <div>
                  <h2 id="safe-group-title" className="display-sub">
                    Xavfsiz guruh
                  </h2>
                  <p className="muted tiny">
                    Vaqtinchalik fayllar va dastur keshlari — o‘chirilganda tizimga zarar
                    yetmaydi.
                  </p>
                </div>
              </div>
              {selectableSafe.length > 0 ? (
                <button
                  type="button"
                  className="btn secondary sm"
                  onClick={() => onToggleSafeAll(!allSafeSelected)}
                >
                  {allSafeSelected ? "Barchasini yechish" : "Xavfsizlarni tanlash"}
                </button>
              ) : null}
            </div>

            <div className="peshtoq-grid">
              {safeTargets.map((t) => (
                <PeshtoqCard
                  key={t.id}
                  target={t}
                  checked={Boolean(checked[t.id])}
                  disabled={busy || !t.exists || t.size === 0}
                  isAdmin={isAdmin}
                  onToggle={(val) => onToggle(t.id, val)}
                />
              ))}
            </div>
          </section>

          <section className="peshtoq-section" aria-labelledby="caution-group-title">
            <div className="peshtoq-section-head">
              <div className="group-title">
                <span className="dot caution" aria-hidden="true" />
                <div>
                  <h2 id="caution-group-title" className="display-sub">
                    Ehtiyot guruhi
                  </h2>
                  <p className="muted tiny">
                    O‘z-o‘zidan tanlanmaydi. Savat butunlay o‘chadi, Gradle keshi keyingi
                    yig‘ishda qayta yuklanadi.
                  </p>
                </div>
              </div>
              <span className="badge caution">
                <AlertTriangleIcon size={12} />
                Qo‘lda tanlanadi
              </span>
            </div>

            <div className="peshtoq-grid">
              {cautionTargets.map((t) => (
                <PeshtoqCard
                  key={t.id}
                  target={t}
                  checked={Boolean(checked[t.id])}
                  disabled={busy || !t.exists || t.size === 0}
                  isAdmin={isAdmin}
                  onToggle={(val) => onToggle(t.id, val)}
                />
              ))}
            </div>
          </section>
        </>
      ) : null}

      <ConfirmModal
        open={confirmOpen}
        targets={selectedTargets}
        totalSize={selectedSize}
        busy={busy}
        onConfirm={handleConfirm}
        onClose={() => setConfirmOpen(false)}
      />
    </div>
  );
}

/**
 * Samarkand Peshtoq (pointed ogive arch — ravoq) category tile card.
 * Pure SVG pointed arch crown frames the top portal; clean solid niche holds all text & numbers.
 */
function PeshtoqCard({
  target,
  checked,
  disabled,
  isAdmin,
  onToggle,
}: {
  target: CleanTarget;
  checked: boolean;
  disabled: boolean;
  isAdmin: boolean;
  onToggle: (v: boolean) => void;
}) {
  const isEmpty = !target.exists || target.size === 0;
  const needsAdminHint = target.id === "windows-temp" && !isAdmin && isEmpty;
  const isCaution = target.risk === "caution";

  return (
    <label
      className={`peshtoq-card${isCaution ? " is-caution" : " is-safe"}${
        checked && !disabled ? " is-checked" : ""
      }${disabled ? " is-disabled" : ""}`}
    >
      {/* Pointed Samarkand peshtoq arch silhouette crown (ornament strictly at top frame) */}
      <div className="peshtoq-crown-wrap" aria-hidden="true">
        <svg
          className="peshtoq-crown"
          viewBox="0 0 320 26"
          preserveAspectRatio="none"
        >
          {/* Outer peshtoq frame rectangle with recessed spandrel */}
          <path d="M0.5 26 V4.5 H319.5 V26" className="peshtoq-outer-frame" />
          {/* Pointed two-center Timurid arch fill (niche surface) */}
          <path
            d="M0.5 26 L0.5 22 C60 22 112 14 160 3.5 C208 14 260 22 319.5 22 L319.5 26 Z"
            className="peshtoq-arch-fill"
          />
          {/* Pointed arch architectural hairline */}
          <path
            d="M0.5 22 C60 22 112 14 160 3.5 C208 14 260 22 319.5 22"
            className="peshtoq-arch-stroke"
          />
        </svg>
        <span className="peshtoq-keystone-gem" />
      </div>

      <div className="peshtoq-body">
        <div className="peshtoq-top">
          <div className="peshtoq-title-wrap">
            <input
              type="checkbox"
              checked={checked && !disabled}
              disabled={disabled}
              onChange={(e) => onToggle(e.target.checked)}
            />
            <span className="peshtoq-title">{target.title}</span>
          </div>
          <span className={`badge sm ${isCaution ? "caution" : "safe"}`}>
            {isCaution ? "Ehtiyot" : "Xavfsiz"}
          </span>
        </div>

        <p className="peshtoq-note">{target.note}</p>

        <span className="mono muted peshtoq-path" title={target.path}>
          {target.path}
        </span>

        <div className="peshtoq-foot">
          {needsAdminHint ? (
            <span className="badge neutral sm">
              <LockIcon size={11} />
              Admin kerak bo‘lishi mumkin
            </span>
          ) : (
            <span className="muted tiny">
              {!target.exists
                ? "Manzil mavjud emas"
                : target.size === 0
                  ? "Bo‘sh"
                  : checked
                    ? "Tozalashga tanlandi"
                    : "Tanlanmagan"}
            </span>
          )}
          <strong className={`peshtoq-size num${isEmpty ? " muted" : ""}`}>
            {target.exists ? target.size_label : "Topilmadi"}
          </strong>
        </div>
      </div>
    </label>
  );
}
