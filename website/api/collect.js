import { cleanStr, ensureSchema, extractGeo, getSql } from "./_lib/db.js";

const APP_EVENT_TYPES = new Set([
  "app_open",
  "heartbeat",
  "scan_completed",
  "cleanup_completed",
  "update_checked",
  "update_installed",
]);

const WEB_EVENT_TYPES = new Set([
  "page_view",
  "download_click",
  "tab_view",
  "treemap_click",
]);

function setCors(req, res) {
  const origin = req.headers.origin || "*";
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

function parseBody(req) {
  if (!req.body) return {};
  if (typeof req.body === "string") {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  return req.body;
}

export default async function handler(req, res) {
  setCors(req, res);
  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  try {
    await ensureSchema();
    const sql = getSql();
    const body = parseBody(req);
    const kind = cleanStr(body.kind, 12);
    const { country, city } = extractGeo(req);

    if (kind === "app") {
      const installId = cleanStr(body.install_id, 64);
      const eventType = cleanStr(body.event_type, 32);
      if (!installId || !APP_EVENT_TYPES.has(eventType)) {
        return res.status(400).json({ ok: false, error: "Invalid app telemetry payload" });
      }

      const appVersion = cleanStr(body.app_version, 24);
      const osVersion = cleanStr(body.os_version, 40);
      const osArch = cleanStr(body.os_arch, 16) || "x64";
      const locale = cleanStr(body.locale, 16).toLowerCase();
      const theme = cleanStr(body.theme, 16).toLowerCase() || "system";
      const isAdmin = Boolean(body.is_admin);

      const rawMeta = body.meta && typeof body.meta === "object" ? body.meta : {};
      const safeMeta = {};
      if (typeof rawMeta.scan_method === "string") safeMeta.scan_method = cleanStr(rawMeta.scan_method, 24);
      if (typeof rawMeta.scan_seconds === "number" && Number.isFinite(rawMeta.scan_seconds)) {
        safeMeta.scan_seconds = Math.max(0, Math.min(36000, Number(rawMeta.scan_seconds.toFixed(2))));
      }
      if (typeof rawMeta.drive_bucket === "string") safeMeta.drive_bucket = cleanStr(rawMeta.drive_bucket, 24);
      if (typeof rawMeta.freed_bytes === "number" && Number.isFinite(rawMeta.freed_bytes)) {
        safeMeta.freed_bytes = Math.max(0, Math.min(10 * 1024 ** 4, Math.round(rawMeta.freed_bytes)));
      }
      if (Array.isArray(rawMeta.clean_targets)) {
        safeMeta.clean_targets = rawMeta.clean_targets
          .filter((t) => typeof t === "string")
          .slice(0, 16)
          .map((t) => cleanStr(t, 32));
      }

      const addSession = eventType === "app_open" ? 1 : 0;
      const addScan = eventType === "scan_completed" ? 1 : 0;
      const addCleanup = eventType === "cleanup_completed" ? 1 : 0;
      const addFreed = eventType === "cleanup_completed" ? Number(safeMeta.freed_bytes || 0) : 0;

      await sql`
        INSERT INTO devices (
          install_id, first_seen, last_seen, app_version, os_version, os_arch,
          locale, theme, is_admin, country, city,
          total_sessions, total_scans, total_cleanups, total_freed_bytes
        )
        VALUES (
          ${installId}, NOW(), NOW(), ${appVersion}, ${osVersion}, ${osArch},
          ${locale}, ${theme}, ${isAdmin}, ${country}, ${city},
          ${Math.max(1, addSession)}, ${addScan}, ${addCleanup}, ${addFreed}
        )
        ON CONFLICT (install_id) DO UPDATE SET
          last_seen = NOW(),
          app_version = CASE WHEN EXCLUDED.app_version <> '' THEN EXCLUDED.app_version ELSE devices.app_version END,
          os_version = CASE WHEN EXCLUDED.os_version <> '' THEN EXCLUDED.os_version ELSE devices.os_version END,
          locale = CASE WHEN EXCLUDED.locale <> '' THEN EXCLUDED.locale ELSE devices.locale END,
          theme = CASE WHEN EXCLUDED.theme <> '' THEN EXCLUDED.theme ELSE devices.theme END,
          is_admin = EXCLUDED.is_admin,
          country = CASE WHEN EXCLUDED.country <> 'XX' THEN EXCLUDED.country ELSE devices.country END,
          city = CASE WHEN EXCLUDED.city <> '' THEN EXCLUDED.city ELSE devices.city END,
          total_sessions = devices.total_sessions + ${addSession},
          total_scans = devices.total_scans + ${addScan},
          total_cleanups = devices.total_cleanups + ${addCleanup},
          total_freed_bytes = devices.total_freed_bytes + ${addFreed}
      `;

      // Record discrete events (skip storing every 3-min heartbeat row to keep DB lean)
      if (eventType !== "heartbeat") {
        await sql`
          INSERT INTO app_events (install_id, event_type, app_version, country, city, meta)
          VALUES (${installId}, ${eventType}, ${appVersion}, ${country}, ${city}, ${JSON.stringify(safeMeta)}::jsonb)
        `;
      }

      return res.status(200).json({ ok: true });
    }

    if (kind === "web") {
      const sessionId = cleanStr(body.session_id, 64);
      const eventType = cleanStr(body.event_type, 32);
      if (!sessionId || !WEB_EVENT_TYPES.has(eventType)) {
        return res.status(400).json({ ok: false, error: "Invalid web analytics payload" });
      }

      const utmSource = cleanStr(body.utm_source, 64).toLowerCase();
      const utmMedium = cleanStr(body.utm_medium, 64).toLowerCase();
      const utmCampaign = cleanStr(body.utm_campaign, 80).toLowerCase();
      const referrer = cleanStr(body.referrer, 120).toLowerCase();
      const deviceType = cleanStr(body.device_type, 16).toLowerCase();
      const osHint = cleanStr(body.os_hint, 24);
      const meta = body.meta && typeof body.meta === "object" ? body.meta : {};

      await sql`
        INSERT INTO web_events (
          session_id, event_type, utm_source, utm_medium, utm_campaign,
          referrer, device_type, os_hint, country, city, meta
        )
        VALUES (
          ${sessionId}, ${eventType}, ${utmSource}, ${utmMedium}, ${utmCampaign},
          ${referrer}, ${deviceType}, ${osHint}, ${country}, ${city}, ${JSON.stringify(meta)}::jsonb
        )
      `;

      return res.status(200).json({ ok: true });
    }

    return res.status(400).json({ ok: false, error: "Unknown telemetry kind" });
  } catch (err) {
    console.error("collect error:", err);
    return res.status(500).json({ ok: false, error: "Internal error" });
  }
}
