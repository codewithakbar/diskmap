import type { ReactNode } from "react";
import { AlertCircleIcon, LockIcon, RefreshIcon } from "../icons";

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="state-box">
      <div className="state-icon">{icon}</div>
      <h3>{title}</h3>
      <p>{description}</p>
      {action ? <div className="state-action">{action}</div> : null}
    </div>
  );
}

export function ErrorState({
  title = "Ma’lumotni yuklab bo‘lmadi",
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="state-box error" role="alert">
      <div className="state-icon danger">
        <AlertCircleIcon size={20} />
      </div>
      <h3>{title}</h3>
      <p>{message}</p>
      {onRetry ? (
        <div className="state-action">
          <button type="button" className="btn secondary" onClick={onRetry}>
            <RefreshIcon size={15} />
            Qayta urinish
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function PermissionNotice({
  title = "Ba’zi tizim papkalariga ruxsat yo‘q",
  body,
  isAdmin,
  onRelaunchAdmin,
}: {
  title?: string;
  body: string;
  isAdmin: boolean;
  onRelaunchAdmin?: () => void;
}) {
  return (
    <div className="callout caution" role="status">
      <LockIcon size={16} />
      <div className="callout-body">
        <strong>{title}</strong>
        <span>{body}</span>
      </div>
      {!isAdmin && onRelaunchAdmin ? (
        <button type="button" className="btn secondary sm" onClick={onRelaunchAdmin}>
          Admin sifatida ochish
        </button>
      ) : null}
    </div>
  );
}

export function LoadingCards({ count = 3 }: { count?: number }) {
  return (
    <div className="skeleton-grid" aria-busy="true" aria-label="Yuklanmoqda">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="skeleton-card">
          <div className="sk-line w-40" />
          <div className="sk-line w-70 lg" />
          <div className="sk-bar" />
          <div className="sk-line w-55" />
        </div>
      ))}
    </div>
  );
}

export function LoadingRows({ count = 6 }: { count?: number }) {
  return (
    <div className="skeleton-rows" aria-busy="true" aria-label="Yuklanmoqda">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="skeleton-row">
          <div className="sk-line w-45" />
          <div className="sk-line w-20" />
        </div>
      ))}
    </div>
  );
}
