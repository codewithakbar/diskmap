import { useMemo } from "react";
import {
  formatBytes,
  formatCount,
  formatDuration,
  isPermissionError,
  type CleanTarget,
  type Drive,
  type ScanResult,
} from "../api";
import {
  AlertTriangleIcon,
  ChevronRightIcon,
  CleanIcon,
  ExternalIcon,
  FileIcon,
  FolderIcon,
  ShieldIcon,
  SummaryIcon,
} from "../icons";
import { EmptyState, ErrorState, PermissionNotice } from "../components/States";
import { AtlasBar } from "../components/AtlasBar";

type SummaryScreenProps = {
  drive?: Drive;
  result: ScanResult | null;
  scanError: string | null;
  cleanupTargets: CleanTarget[];
  cleanupLoading: boolean;
  isAdmin: boolean;
  running: boolean;
  onStartScan: () => void;
  onOpenFolder: (path: string) => void;
  onOpenAllFolders: () => void;
  onOpenLargeFiles: () => void;
  onOpenCleanup: () => void;
  onOpenExplorer: (path: string) => void;
  onRelaunchAdmin: () => void;
};

export function SummaryScreen({
  drive,
  result,
  scanError,
  cleanupTargets,
  cleanupLoading,
  isAdmin,
  running,
  onStartScan,
  onOpenFolder,
  onOpenAllFolders,
  onOpenLargeFiles,
  onOpenCleanup,
  onOpenExplorer,
  onRelaunchAdmin,
}: SummaryScreenProps) {
  const safeCleanSize = useMemo(
    () =>
      cleanupTargets
        .filter((t) => t.risk === "safe" && t.exists)
        .reduce((sum, t) => sum + t.size, 0),
    [cleanupTargets],
  );
  const cautionCleanSize = useMemo(
    () =>
      cleanupTargets
        .filter((t) => t.risk === "caution" && t.exists)
        .reduce((sum, t) => sum + t.size, 0),
    [cleanupTargets],
  );
  const tempAndCacheTargets = useMemo(
    () => cleanupTargets.filter((t) => t.id !== "recycle" && t.exists),
    [cleanupTargets],
  );
  const tempAndCacheSize = useMemo(
    () => tempAndCacheTargets.reduce((sum, t) => sum + t.size, 0),
    [tempAndCacheTargets],
  );

  const topFolder = useMemo(() => {
    if (!result) return null;
    return result.children.find((c) => c.is_dir) ?? result.children[0] ?? null;
  }, [result]);

  const biggestFile = result?.large_files[0] ?? null;
  const showCleanupLoading = cleanupLoading && cleanupTargets.length === 0;

  const permErrorsCount = useMemo(() => {
    if (!result) return 0;
    return result.children.filter((c) => isPermissionError(c.error)).length;
  }, [result]);

  if (scanError && !result) {
    return (
      <div className="screen">
        <header className="screen-head">
          <div>
            <h1 className="display-title">Xulosa</h1>
            <p className="subtitle">Skanerlash vaqtida xatolik yuz berdi.</p>
          </div>
        </header>
        <ErrorState title="Skanerlash tugamadi" message={scanError} onRetry={onStartScan} />
      </div>
    );
  }

  if (!result) {
    return (
      <div className="screen">
        <header className="screen-head">
          <div>
            <h1 className="display-title">
              {drive ? `${drive.id} disk xulosasi` : "Xulosa"}
            </h1>
            <p className="subtitle">
              “Nega diskda joy yetmayapti?” savoliga aniq javob olish uchun diskni skanerlang.
            </p>
          </div>
        </header>

        <EmptyState
          icon={<SummaryIcon size={20} />}
          title="Disk hali skanerlanmagan"
          description={
            drive
              ? `${drive.id} diskida ${drive.used_label} band (${drive.used_pct.toFixed(1)}%). Qaysi papka va fayllar eng ko‘p joy olayotganini bilish uchun skanerlang.`
              : "Tahlilni boshlash uchun disk tanlang va skanerlang."
          }
          action={
            <button
              type="button"
              className="btn primary"
              disabled={running || !drive}
              onClick={onStartScan}
            >
              {drive ? `${drive.id} diskini skanerlash` : "Skanerlash"}
            </button>
          }
        />

        {!showCleanupLoading && safeCleanSize > 0 ? (
          <div className="callout safe">
            <ShieldIcon size={16} />
            <div className="callout-body">
              <strong>Skanlamasdan ham {formatBytes(safeCleanSize)} bo‘shatish mumkin</strong>
              <span>Kesh va Temp papkalarida xavfsiz o‘chiriladigan fayllar topildi.</span>
            </div>
            <button type="button" className="btn secondary sm" onClick={onOpenCleanup}>
              Tozalashga o‘tish
            </button>
          </div>
        ) : null}
      </div>
    );
  }

  const topItems = result.children.slice(0, 8);
  const maxItemSize = Math.max(1, ...topItems.map((i) => i.size));
  const isCritical = drive ? drive.used_pct >= 92 : false;
  const isLow = drive ? drive.used_pct >= 85 && !isCritical : false;
  const topFolderShare =
    topFolder && result.size > 0 ? Math.round((topFolder.size / result.size) * 100) : 0;

  return (
    <div className="screen">
      <header className="screen-head">
        <div>
          <h1 className="display-title">
            {drive ? `${drive.id} disk xulosasi` : `${result.path} xulosasi`}
          </h1>
          <p className="subtitle">
            {formatCount(result.file_count)} fayl · {formatCount(result.dir_count)} papka ·{" "}
            {formatDuration(result.elapsed)} (
            {result.method === "ntfs-mft" ? "NTFS MFT" : "Oddiy rejim"})
          </p>
        </div>
        <div className="head-actions">
          <button
            type="button"
            className="btn secondary"
            onClick={onStartScan}
            disabled={running}
          >
            Qayta skanerlash
          </button>
          <button type="button" className="btn primary" onClick={onOpenCleanup}>
            <CleanIcon size={15} />
            Tozalashga o‘tish
          </button>
        </div>
      </header>

      {drive && (isCritical || isLow) ? (
        <div className={`callout ${isCritical ? "danger" : "caution"}`}>
          <AlertTriangleIcon size={16} />
          <div className="callout-body">
            <strong>
              {isCritical ? "Disk deyarli to‘lgan" : "Diskda bo‘sh joy kam qoldi"}
            </strong>
            <span>
              {drive.id} diskida atigi {drive.free_label} bo‘sh ({drive.used_pct.toFixed(1)}%
              band). Avval kesh va Temp fayllarni xavfsiz tozalab ko‘ring.
            </span>
          </div>
          <button type="button" className="btn secondary sm" onClick={onOpenCleanup}>
            Bo‘shatish
          </button>
        </div>
      ) : null}

      {/* Asymmetric Koshin Summary Mosaic (NOT 4 identical cards) */}
      <section className="summary-mosaic" aria-label="Asosiy xulosa ko‘rsatkichlari">
        <div className="summary-primary">
          <div className="koshin-frieze" aria-hidden="true">
            <span className="frieze-diamond" />
            <span className="frieze-rule" />
            <span className="frieze-diamond accent" />
            <span className="frieze-rule" />
            <span className="frieze-diamond" />
          </div>

          <div className="summary-primary-split">
            <button
              type="button"
              className="summary-spotlight"
              disabled={!topFolder || !topFolder.is_dir}
              onClick={() => topFolder && topFolder.is_dir && onOpenFolder(topFolder.path)}
            >
              <div className="kpi-head">
                <span className="eyebrow">Eng katta papka</span>
                <FolderIcon size={16} className="muted" />
              </div>
              <strong className="summary-big-num num">
                {topFolder ? topFolder.size_label : "—"}
              </strong>
              <span className="summary-name" title={topFolder?.path}>
                {topFolder ? topFolder.name : "Topilmadi"}
              </span>
              <span className="muted tiny num">
                {topFolder && result.size > 0
                  ? `Tekshirilgan hajmning ${topFolderShare}% qismi · Ichkariga kirish`
                  : "Papkalar bo‘limida ko‘rish"}
              </span>
            </button>

            <button
              type="button"
              className="summary-spotlight safe-niche"
              onClick={onOpenCleanup}
            >
              <div className="kpi-head">
                <span className="eyebrow text-safe">Bo‘shatish mumkin</span>
                <ShieldIcon size={16} className="text-safe" />
              </div>
              <strong className="summary-big-num num text-safe">
                {showCleanupLoading ? "…" : formatBytes(safeCleanSize)}
              </strong>
              <span className="summary-name">Xavfsiz kesh va Temp</span>
              <span className="muted tiny num">
                {!showCleanupLoading && cautionCleanSize > 0
                  ? `Ehtiyot guruhi bilan yana +${formatBytes(cautionCleanSize)}`
                  : "Shaxsiy fayllarga tegilmaydi"}
              </span>
            </button>
          </div>
        </div>

        <div className="summary-stack">
          <button type="button" className="summary-plate" onClick={onOpenCleanup}>
            <div className="plate-head">
              <span className="kpi-label">Temp va kesh hajmi</span>
              <CleanIcon size={15} className="muted" />
            </div>
            <div className="plate-row">
              <strong className="plate-val num">
                {showCleanupLoading ? "Hisoblanmoqda…" : formatBytes(tempAndCacheSize)}
              </strong>
              <span className="muted tiny">
                {showCleanupLoading
                  ? "Tekshirilmoqda"
                  : `${tempAndCacheTargets.filter((t) => t.size > 0).length} ta manzil`}
              </span>
            </div>
            <span className="muted tiny">Temp, npm, pip, IDE va Gradle keshlari</span>
          </button>

          <button
            type="button"
            className="summary-plate"
            disabled={!biggestFile}
            onClick={() => biggestFile && onOpenExplorer(biggestFile.path)}
          >
            <div className="plate-head">
              <span className="kpi-label">Eng katta fayl</span>
              <FileIcon size={15} className="muted" />
            </div>
            <div className="plate-row">
              <strong className="plate-val num">
                {biggestFile ? biggestFile.size_label : "Topilmadi"}
              </strong>
              {biggestFile ? (
                <span className="muted tiny">Explorerda ochish</span>
              ) : null}
            </div>
            <span className="mono muted tiny plate-sub" title={biggestFile?.path}>
              {biggestFile ? biggestFile.name : "32 MB dan katta fayl yo‘q"}
            </span>
          </button>
        </div>
      </section>

      {drive ? (
        <section className="card">
          <div className="card-head">
            <div>
              <h2>Disk bandligi</h2>
              <p className="muted tiny">
                Ko‘rinadigan fayllar: <span className="num">{result.size_label}</span> · Windows
                band deb ko‘rsatgan hajm: <span className="num">{drive.used_label}</span>
              </p>
            </div>
            <div className="capacity-nums num">
              <strong className="text-safe">{drive.free_label} bo‘sh</strong>
              <span className="muted"> / {drive.total_label}</span>
            </div>
          </div>
          <AtlasBar
            pct={drive.used_pct}
            label={`${drive.id} diski bandligi`}
            size="lg"
          />
          {!isAdmin && drive.used - result.size > 5 * 1024 ** 3 ? (
            <p className="muted tiny card-note">
              Farq ({formatBytes(drive.used - result.size)}) odatda Windows tizim himoyasi,
              tiklash nuqtalari va ruxsatsiz tizim papkalariga tegishli bo‘ladi.
            </p>
          ) : null}
        </section>
      ) : null}

      <section className="card">
        <div className="card-head">
          <div>
            <h2>Eng ko‘p joy olgan papkalar</h2>
            <p className="muted tiny">Ichkariga kirib koshin mozaikasida ko‘rish uchun bosing</p>
          </div>
          <div className="row-actions">
            <button type="button" className="btn ghost sm" onClick={onOpenLargeFiles}>
              Katta fayllar
              <ChevronRightIcon size={14} />
            </button>
            <button type="button" className="btn secondary sm" onClick={onOpenAllFolders}>
              Barcha papkalar
              <ChevronRightIcon size={14} />
            </button>
          </div>
        </div>

        <div className="rank-list">
          {topItems.map((item) => {
            const share = result.size > 0 ? (item.size / result.size) * 100 : 0;
            return (
              <div key={item.path} className="rank-row">
                <button
                  type="button"
                  className="rank-main"
                  onClick={() =>
                    item.is_dir ? onOpenFolder(item.path) : onOpenExplorer(item.path)
                  }
                >
                  <span className="rank-icon">
                    {item.is_dir ? <FolderIcon size={15} /> : <FileIcon size={15} />}
                  </span>
                  <span className="rank-name" title={item.path}>
                    {item.name}
                  </span>
                  <span className="rank-track">
                    <span
                      className="rank-fill"
                      style={{ width: `${Math.max(2, (item.size / maxItemSize) * 100)}%` }}
                    />
                  </span>
                  <span className="rank-size num">{item.size_label}</span>
                  <span className="rank-pct num muted">
                    {share >= 1 ? `${Math.round(share)}%` : `${share.toFixed(1)}%`}
                  </span>
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  title="Explorerda ochish"
                  aria-label={`${item.name} — Explorerda ochish`}
                  onClick={() => onOpenExplorer(item.path)}
                >
                  <ExternalIcon size={14} />
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {!isAdmin || permErrorsCount > 0 ? (
        <PermissionNotice
          title={
            permErrorsCount > 0
              ? `${permErrorsCount} ta tizim papkasiga ruxsat berilmadi`
              : "Oddiy rejimda ishlamoqda"
          }
          body="Windows ayrim himoyalangan tizim papkalarini oddiy foydalanuvchiga bermaydi. To‘liq va tezroq NTFS tahlili uchun ilovani administrator sifatida ochishingiz mumkin."
          isAdmin={isAdmin}
          onRelaunchAdmin={onRelaunchAdmin}
        />
      ) : null}
    </div>
  );
}
