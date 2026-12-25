import { neon } from "@neondatabase/serverless";

let _sql = null;
let _schemaReady = false;

export function getSql() {
  if (!_sql) {
    const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
    if (!url) {
      throw new Error("DATABASE_URL is not configured");
    }
    _sql = neon(url);
  }
  return _sql;
}

export async function ensureSchema() {
  if (_schemaReady) return;
  const sql = getSql();

  await sql`
    CREATE TABLE IF NOT EXISTS devices (
      install_id TEXT PRIMARY KEY,
      first_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      app_version TEXT NOT NULL DEFAULT '',
      os_version TEXT NOT NULL DEFAULT '',
      os_arch TEXT NOT NULL DEFAULT 'x64',
      locale TEXT NOT NULL DEFAULT '',
      theme TEXT NOT NULL DEFAULT 'system',
      is_admin BOOLEAN NOT NULL DEFAULT FALSE,
      country TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      total_sessions INT NOT NULL DEFAULT 1,
      total_scans INT NOT NULL DEFAULT 0,
      total_cleanups INT NOT NULL DEFAULT 0,
      total_freed_bytes BIGINT NOT NULL DEFAULT 0
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS app_events (
      id BIGSERIAL PRIMARY KEY,
      install_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      app_version TEXT NOT NULL DEFAULT '',
      country TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      meta JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS web_events (
      id BIGSERIAL PRIMARY KEY,
      session_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      utm_source TEXT NOT NULL DEFAULT '',
      utm_medium TEXT NOT NULL DEFAULT '',
      utm_campaign TEXT NOT NULL DEFAULT '',
      referrer TEXT NOT NULL DEFAULT '',
      device_type TEXT NOT NULL DEFAULT '',
      os_hint TEXT NOT NULL DEFAULT '',
      country TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      meta JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`CREATE INDEX IF NOT EXISTS idx_devices_last_seen ON devices (last_seen DESC)`;
  await sql`CREATE INDEX IF NOT EXISTS idx_devices_first_seen ON devices (first_seen DESC)`;
  await sql`CREATE INDEX IF NOT EXISTS idx_app_events_created ON app_events (created_at DESC)`;
  await sql`CREATE INDEX IF NOT EXISTS idx_app_events_type ON app_events (event_type, created_at DESC)`;
  await sql`CREATE INDEX IF NOT EXISTS idx_web_events_created ON web_events (created_at DESC)`;
  await sql`CREATE INDEX IF NOT EXISTS idx_web_events_type ON web_events (event_type, created_at DESC)`;

  _schemaReady = true;
}

/**
 * Extract coarse country & city from Vercel Edge headers ONLY.
 * Raw IP addresses are NEVER read or stored.
 */
export function extractGeo(req) {
  const rawCountry = String(req.headers["x-vercel-ip-country"] || "").trim().toUpperCase().slice(0, 8);
  let rawCity = String(req.headers["x-vercel-ip-city"] || "").trim();
  try {
    rawCity = decodeURIComponent(rawCity);
  } catch {
    // keep raw
  }
  return {
    country: rawCountry || "XX",
    city: rawCity.slice(0, 64),
  };
}

export function cleanStr(val, max = 64) {
  if (typeof val !== "string") return "";
  return val.trim().slice(0, max);
}
