import { requireAdmin } from "../_lib/auth.js";
import { ensureSchema, getSql } from "../_lib/db.js";

function rangeDays(raw) {
  if (raw === "24h") return 1;
  if (raw === "7d") return 7;
  if (raw === "all") return 3650;
  return 30;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }
  if (!requireAdmin(req, res)) return;

  try {
    await ensureSchema();
    const sql = getSql();
    const days = rangeDays(String(req.query?.range || "30d"));
    const trendDays = Math.min(days === 1 ? 7 : days, 30);

    const [
      overviewRows,
      funnelRows,
      trendAppRows,
      trendWebRows,
      sourceRows,
      campaignRows,
      countryRows,
      cityRows,
      versionRows,
      osRows,
      localeRows,
      themeRows,
      scanMethodRows,
      cleanTargetRows,
      webDeviceRows,
      recentDevices,
    ] = await Promise.all([
      sql`
        SELECT
          COUNT(*) FILTER (WHERE last_seen >= NOW() - INTERVAL '5 minutes')::int AS online_now,
          COUNT(*) FILTER (WHERE last_seen >= NOW() - INTERVAL '1 hour')::int AS online_1h,
          COUNT(*)::int AS total_devices,
          COUNT(*) FILTER (WHERE first_seen >= CURRENT_DATE)::int AS new_today,
          COUNT(*) FILTER (WHERE first_seen >= NOW() - MAKE_INTERVAL(days => ${days}))::int AS new_in_range,
          COUNT(*) FILTER (WHERE last_seen >= NOW() - INTERVAL '1 day')::int AS dau,
          COUNT(*) FILTER (WHERE last_seen >= NOW() - INTERVAL '7 days')::int AS wau,
          COUNT(*) FILTER (WHERE last_seen >= NOW() - INTERVAL '30 days')::int AS mau,
          COUNT(*) FILTER (WHERE first_seen <= NOW() - INTERVAL '1 day')::int AS cohort_d1,
          COUNT(*) FILTER (WHERE first_seen <= NOW() - INTERVAL '1 day' AND last_seen >= first_seen + INTERVAL '20 hours')::int AS retained_d1,
          COUNT(*) FILTER (WHERE first_seen <= NOW() - INTERVAL '7 days')::int AS cohort_d7,
          COUNT(*) FILTER (WHERE first_seen <= NOW() - INTERVAL '7 days' AND last_seen >= first_seen + INTERVAL '6 days')::int AS retained_d7,
          COUNT(*) FILTER (WHERE is_admin = TRUE)::int AS admin_devices,
          COALESCE(SUM(total_scans), 0)::bigint AS total_scans,
          COALESCE(SUM(total_cleanups), 0)::bigint AS total_cleanups,
          COALESCE(SUM(total_freed_bytes), 0)::bigint AS total_freed_bytes
        FROM devices
      `,
      sql`
        SELECT
          COUNT(*) FILTER (WHERE event_type = 'page_view')::int AS page_views,
          COUNT(DISTINCT session_id) FILTER (WHERE event_type = 'page_view')::int AS unique_visitors,
          COUNT(*) FILTER (WHERE event_type = 'download_click')::int AS download_clicks,
          COUNT(DISTINCT session_id) FILTER (WHERE event_type = 'download_click')::int AS unique_downloaders
        FROM web_events
        WHERE created_at >= NOW() - MAKE_INTERVAL(days => ${days})
      `,
      sql`
        SELECT
          TO_CHAR(d::date, 'YYYY-MM-DD') AS day,
          (SELECT COUNT(DISTINCT install_id)::int FROM app_events ae WHERE ae.created_at::date = d::date) AS active_devices,
          (SELECT COUNT(*)::int FROM devices dv WHERE dv.first_seen::date = d::date) AS new_devices,
          (SELECT COALESCE(SUM((ae.meta->>'freed_bytes')::bigint), 0)::bigint FROM app_events ae WHERE ae.event_type = 'cleanup_completed' AND ae.created_at::date = d::date) AS freed_bytes
        FROM generate_series(CURRENT_DATE - (${trendDays - 1})::int, CURRENT_DATE, INTERVAL '1 day') AS d
        ORDER BY d ASC
      `,
      sql`
        SELECT
          TO_CHAR(created_at::date, 'YYYY-MM-DD') AS day,
          COUNT(*) FILTER (WHERE event_type = 'page_view')::int AS page_views,
          COUNT(*) FILTER (WHERE event_type = 'download_click')::int AS downloads
        FROM web_events
        WHERE created_at >= CURRENT_DATE - (${trendDays - 1})::int
        GROUP BY created_at::date
      `,
      sql`
        SELECT
          COALESCE(NULLIF(utm_source, ''), NULLIF(referrer, ''), 'Direct') AS source,
          COUNT(*) FILTER (WHERE event_type = 'page_view')::int AS visits,
          COUNT(*) FILTER (WHERE event_type = 'download_click')::int AS downloads
        FROM web_events
        WHERE created_at >= NOW() - MAKE_INTERVAL(days => ${days})
        GROUP BY 1
        ORDER BY visits DESC, downloads DESC
        LIMIT 12
      `,
      sql`
        SELECT
          utm_campaign AS campaign,
          COALESCE(NULLIF(utm_source, ''), 'direct') AS source,
          COUNT(*) FILTER (WHERE event_type = 'page_view')::int AS visits,
          COUNT(*) FILTER (WHERE event_type = 'download_click')::int AS downloads
        FROM web_events
        WHERE utm_campaign <> '' AND created_at >= NOW() - MAKE_INTERVAL(days => ${days})
        GROUP BY 1, 2
        ORDER BY downloads DESC, visits DESC
        LIMIT 10
      `,
      sql`
        SELECT
          COALESCE(NULLIF(country, ''), 'XX') AS country,
          COUNT(*)::int AS devices
        FROM devices
        GROUP BY 1
        ORDER BY devices DESC
        LIMIT 12
      `,
      sql`
        SELECT
          city,
          COALESCE(NULLIF(country, ''), 'XX') AS country,
          COUNT(*)::int AS devices
        FROM devices
        WHERE city <> ''
        GROUP BY 1, 2
        ORDER BY devices DESC
        LIMIT 12
      `,
      sql`
        SELECT COALESCE(NULLIF(app_version, ''), 'noma’lum') AS label, COUNT(*)::int AS count
        FROM devices GROUP BY 1 ORDER BY count DESC LIMIT 10
      `,
      sql`
        SELECT COALESCE(NULLIF(os_version, ''), 'Windows') AS label, COUNT(*)::int AS count
        FROM devices GROUP BY 1 ORDER BY count DESC LIMIT 10
      `,
      sql`
        SELECT COALESCE(NULLIF(locale, ''), 'noma’lum') AS label, COUNT(*)::int AS count
        FROM devices GROUP BY 1 ORDER BY count DESC LIMIT 10
      `,
      sql`
        SELECT COALESCE(NULLIF(theme, ''), 'system') AS label, COUNT(*)::int AS count
        FROM devices GROUP BY 1 ORDER BY count DESC LIMIT 6
      `,
      sql`
        SELECT COALESCE(NULLIF(meta->>'scan_method', ''), 'unknown') AS label, COUNT(*)::int AS count,
               ROUND(AVG(NULLIF((meta->>'scan_seconds')::numeric, 0)), 1) AS avg_sec
        FROM app_events
        WHERE event_type = 'scan_completed' AND created_at >= NOW() - MAKE_INTERVAL(days => ${days})
        GROUP BY 1 ORDER BY count DESC
      `,
      sql`
        SELECT tgt AS label, COUNT(*)::int AS count
        FROM app_events, jsonb_array_elements_text(COALESCE(meta->'clean_targets', '[]'::jsonb)) AS tgt
        WHERE event_type = 'cleanup_completed' AND created_at >= NOW() - MAKE_INTERVAL(days => ${days})
        GROUP BY 1 ORDER BY count DESC LIMIT 12
      `,
      sql`
        SELECT COALESCE(NULLIF(device_type, ''), 'desktop') AS label,
               COUNT(*) FILTER (WHERE event_type = 'page_view')::int AS visits,
               COUNT(*) FILTER (WHERE event_type = 'download_click')::int AS downloads
        FROM web_events
        WHERE created_at >= NOW() - MAKE_INTERVAL(days => ${days})
        GROUP BY 1 ORDER BY visits DESC
      `,
      sql`
        SELECT
          LEFT(install_id, 8) AS short_id,
          (last_seen >= NOW() - INTERVAL '5 minutes') AS online,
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
        LIMIT 40
      `,
    ]);

    const ov = overviewRows[0] || {};
    const fn = funnelRows[0] || {};
    const webMap = new Map(trendWebRows.map((r) => [r.day, r]));

    const dailyTrend = trendAppRows.map((r) => {
      const w = webMap.get(r.day) || { page_views: 0, downloads: 0 };
      return {
        day: r.day,
        active_devices: Number(r.active_devices || 0),
        new_devices: Number(r.new_devices || 0),
        freed_mb: Math.round(Number(r.freed_bytes || 0) / (1024 * 1024)),
        page_views: Number(w.page_views || 0),
        downloads: Number(w.downloads || 0),
      };
    });

    const totalDevices = Number(ov.total_devices || 0);
    const totalCleanups = Number(ov.total_cleanups || 0);
    const totalFreedBytes = Number(ov.total_freed_bytes || 0);
    const mau = Number(ov.mau || 0);
    const dau = Number(ov.dau || 0);

    const uniqueVisitors = Number(fn.unique_visitors || 0);
    const uniqueDownloaders = Number(fn.unique_downloaders || 0);
    const installsInRange = Number(ov.new_in_range || 0);

    return res.status(200).json({
      ok: true,
      generated_at: new Date().toISOString(),
      range: String(req.query?.range || "30d"),
      overview: {
        online_now: Number(ov.online_now || 0),
        online_1h: Number(ov.online_1h || 0),
        total_devices: totalDevices,
        new_today: Number(ov.new_today || 0),
        new_in_range: installsInRange,
        dau,
        wau: Number(ov.wau || 0),
        mau,
        stickiness_pct: mau > 0 ? Number(((dau / mau) * 100).toFixed(1)) : 0,
        d1_retention_pct:
          Number(ov.cohort_d1 || 0) > 0
            ? Number(((Number(ov.retained_d1 || 0) / Number(ov.cohort_d1)) * 100).toFixed(1))
            : null,
        d7_retention_pct:
          Number(ov.cohort_d7 || 0) > 0
            ? Number(((Number(ov.retained_d7 || 0) / Number(ov.cohort_d7)) * 100).toFixed(1))
            : null,
        admin_pct:
          totalDevices > 0
            ? Number(((Number(ov.admin_devices || 0) / totalDevices) * 100).toFixed(1))
            : 0,
        total_scans: Number(ov.total_scans || 0),
        total_cleanups: totalCleanups,
        total_freed_bytes: totalFreedBytes,
        avg_freed_bytes: totalCleanups > 0 ? Math.round(totalFreedBytes / totalCleanups) : 0,
      },
      funnel: {
        page_views: Number(fn.page_views || 0),
        unique_visitors: uniqueVisitors,
        download_clicks: Number(fn.download_clicks || 0),
        unique_downloaders: uniqueDownloaders,
        installs_in_range: installsInRange,
        visit_to_download_pct:
          uniqueVisitors > 0 ? Number(((uniqueDownloaders / uniqueVisitors) * 100).toFixed(1)) : 0,
        download_to_install_pct:
          uniqueDownloaders > 0
            ? Number((Math.min(100, (installsInRange / uniqueDownloaders) * 100)).toFixed(1))
            : 0,
      },
      daily_trend: dailyTrend,
      marketing: {
        sources: sourceRows.map((s) => ({
          source: s.source,
          visits: Number(s.visits || 0),
          downloads: Number(s.downloads || 0),
          ctr_pct:
            Number(s.visits || 0) > 0
              ? Number(((Number(s.downloads || 0) / Number(s.visits)) * 100).toFixed(1))
              : 0,
        })),
        campaigns: campaignRows,
        web_devices: webDeviceRows,
      },
      geography: {
        countries: countryRows,
        cities: cityRows,
      },
      product: {
        versions: versionRows,
        os_versions: osRows,
        locales: localeRows,
        themes: themeRows,
        scan_methods: scanMethodRows,
        clean_targets: cleanTargetRows,
      },
      recent_devices: recentDevices.map((d) => ({
        ...d,
        total_freed_bytes: Number(d.total_freed_bytes || 0),
      })),
    });
  } catch (err) {
    console.error("admin/stats error:", err);
    return res.status(500).json({ ok: false, error: "Analitika ma’lumotlarini yuklashda xato" });
  }
}
