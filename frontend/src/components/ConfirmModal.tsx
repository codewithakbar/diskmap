import { useEffect, useRef } from "react";
import { formatBytes, type CleanTarget } from "../api";
import { AlertTriangleIcon, ShieldIcon, XIcon } from "../icons";

type ConfirmModalProps = {
  open: boolean;
  targets: CleanTarget[];
  totalSize: number;
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
};

export function ConfirmModal({
  open,
  targets,
  totalSize,
  busy,
  onConfirm,
  onClose,
}: ConfirmModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    cancelBtnRef.current?.focus();
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === "Tab" && dialogRef.current) {
        const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, busy, onClose]);

  if (!open) return null;

  const hasCaution = targets.some((t) => t.risk === "caution");

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="clean-confirm-title"
        aria-describedby="clean-confirm-desc"
      >
        <div className="koshin-frieze modal-frieze" aria-hidden="true">
          <span className="frieze-diamond" />
          <span className="frieze-rule" />
          <span className="frieze-diamond accent" />
          <span className="frieze-rule" />
          <span className="frieze-diamond" />
        </div>
        <div className="modal-inner">
          <div className="modal-head">
          <div className="modal-title-row">
            <span className="modal-icon danger">
              <AlertTriangleIcon size={18} />
            </span>
            <h2 id="clean-confirm-title">Tanlangan fayllarni o‘chirishni tasdiqlaysizmi?</h2>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Oynani yopish"
            disabled={busy}
            onClick={onClose}
          >
            <XIcon size={16} />
          </button>
        </div>

        <p id="clean-confirm-desc" className="modal-desc">
          Quyidagi {targets.length} ta manzildan taxminan{" "}
          <strong className="num">{formatBytes(totalSize)}</strong> kesh va vaqtinchalik fayl
          o‘chiriladi. Band bo‘lgan fayllar xavfsiz o‘tkazib yuboriladi.
        </p>

        <ul className="modal-list">
          {targets.map((t) => (
            <li key={t.id}>
              <div>
                <span className="modal-item-title">{t.title}</span>
                <span className={`badge ${t.risk === "safe" ? "safe" : "caution"}`}>
                  {t.risk === "safe" ? "Xavfsiz" : "Ehtiyot"}
                </span>
              </div>
              <span className="num modal-item-size">{t.size_label}</span>
            </li>
          ))}
        </ul>

        {hasCaution ? (
          <div className="callout caution compact">
            <AlertTriangleIcon size={15} />
            <span>
              “Ehtiyot” guruhidagi elementlar ham tanlangan (masalan, Savat fayllari butunlay
              o‘chadi yoki Gradle keyingi yig‘ishda paketlarni qayta yuklaydi).
            </span>
          </div>
        ) : null}

        <div className="callout safe compact">
          <ShieldIcon size={15} />
          <span>
            Hujjatlar, Desktop, Downloads, o‘rnatilgan dasturlar va Cursor suhbatlar bazasiga
            tegilmaydi.
          </span>
        </div>

        <div className="modal-actions">
          <button
            ref={cancelBtnRef}
            type="button"
            className="btn secondary"
            disabled={busy}
            onClick={onClose}
          >
            Bekor qilish
          </button>
          <button type="button" className="btn danger" disabled={busy} onClick={onConfirm}>
            {busy ? "Tozalanmoqda…" : `O‘chirish (${formatBytes(totalSize)})`}
          </button>
        </div>
        </div>
      </div>
    </div>
  );
}
