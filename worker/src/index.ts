import { SUMMARY_INTERVAL_MS, type Env } from "./config.js";
import { fetchForecast } from "./ec.js";
import { detect } from "./deltas.js";
import { pushNtfy } from "./notify.js";
import { buildSummaryMarkdown, r2Key } from "./rollup.js";
import { handleRequest } from "./api.js";
import {
  clearStaleAlerts,
  getLastSummary,
  insertAlert,
  insertSnapshots,
  latestSnapshotsByDate,
  listActiveLocations,
  openAlerts,
  pruneOldSnapshots,
  setLastSummary,
  updateAlertValue,
  type LocationRow,
} from "./db.js";

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    return handleRequest(req, env);
  },

  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(runHourly(env));
  },
};

export async function runHourly(env: Env): Promise<void> {
  const locations = await listActiveLocations(env.DB);
  for (const loc of locations) {
    try {
      await processLocation(env, loc);
    } catch (err) {
      console.error(`[${loc.id}] failed:`, err);
    }
  }
}

async function processLocation(env: Env, loc: LocationRow): Promise<void> {
  const now = new Date();
  const nowIso = now.toISOString();

  const forecast = await fetchForecast(env.EC_DATAMART_BASE, loc.province, loc.site_code);
  const latestByDate = await latestSnapshotsByDate(env.DB, loc.id);
  const open = await openAlerts(env.DB, loc.id);

  const { newEvents, corrections, snapshots } = detect(loc.id, forecast.days, latestByDate, open);

  await insertSnapshots(env.DB, nowIso, snapshots);

  for (const ev of newEvents) {
    const topic = topicFor(loc, ev.event_type);
    await pushNtfy(env.NTFY_BASE_URL, topic, ev.message, {
      title: `${loc.name}: ${ev.event_type}`,
      tags: [ev.event_type],
    });
    await insertAlert(env.DB, loc.id, ev.event_type, ev.event_timestamp, ev.value, nowIso);
  }

  for (const c of corrections) {
    const topic = topicFor(loc, c.event_type);
    await pushNtfy(env.NTFY_BASE_URL, topic, c.message, {
      title: `${loc.name}: ${c.event_type} correction`,
      tags: [c.event_type, "warning"],
      priority: 4,
    });
    await updateAlertValue(env.DB, c.alert_id, c.new_value, nowIso);
  }

  await clearStaleAlerts(env.DB, loc.id, nowIso);

  // 24h rollup
  const last = await getLastSummary(env.DB, loc.id);
  const lastMs = last ? Date.parse(last) : 0;
  if (now.getTime() - lastMs >= SUMMARY_INTERVAL_MS) {
    const freshByDate = new Map(snapshots.map((s) => [s.forecast_date, s]));
    const md = buildSummaryMarkdown(loc, freshByDate, now);
    if (env.ARCHIVE) {
      const key = r2Key(loc.id, now);
      await env.ARCHIVE.put(key, md, { httpMetadata: { contentType: "text/markdown" } });
      await pushNtfy(env.NTFY_BASE_URL, `${loc.ntfy_topic_base}-summary`, `Daily summary: ${key}`, {
        title: `${loc.name}: daily summary`,
        tags: ["page_facing_up"],
      });
    } else {
      // R2 not configured: push the summary body directly so subscribers still see it.
      await pushNtfy(env.NTFY_BASE_URL, `${loc.ntfy_topic_base}-summary`, md, {
        title: `${loc.name}: daily summary`,
        tags: ["page_facing_up"],
      });
    }
    await setLastSummary(env.DB, loc.id, nowIso);
  }

  const retention = Number(env.SNAPSHOT_RETENTION_DAYS) || 14;
  await pruneOldSnapshots(env.DB, loc.id, retention);
}

function topicFor(loc: LocationRow, event: "frost" | "rain" | "snow"): string {
  return `${loc.ntfy_topic_base}-${event}`;
}
