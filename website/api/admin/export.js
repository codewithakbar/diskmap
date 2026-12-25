import { requireAdmin } from "../_lib/auth.js";
import { ensureSchema, getSql } from "../_lib/db.js";

function csvCell(val) {
  const s = String(val ?? "");
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export default async function handler(req, res) {
  if (req.method !== "GET") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }
  if (!requireAdmin(req, res)) return;

  try {
    await ensureSchema();
    const sql = getSql();
    const rows = await sql`
      SELECT
        LEFT(install_id, 8) AS short_id,
        first_seen,
        last_seen,
        app_version,
        os_version,
        locale,
        theme,
        is_admin,
        country,
        city,
        total_sessions,
        total_scans,
        total_cleanups,
        total_freed_bytes
      FROM devices
      ORDER BY last_seen DESC
      LIMIT 5000
    `;

    const headers = [
      "short_id",
      "first_seen",
      "last_seen",
      "app_version",
      "os_version",
      "locale",
      "theme",
      "is_admin",
      "country",
      "city",
      "total_sessions",
      "total_scans",
      "total_cleanups",
      "total_freed_bytes",
    ];
    const lines = [headers.join(",")];
    for (const r of rows) {
      lines.push(headers.map((h) => csvCell(r[h])).join(","));
    }

    const today = new Date().toISOString().slice(0, 10);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="diskmap-devices-${today}.csv"`);
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).send("\uFEFF" + lines.join("\r\n"));
  } catch (err) {
    console.error("admin/export error:", err);
    return res.status(500).json({ ok: false, error: "CSV eksportida xato" });
  }
}
