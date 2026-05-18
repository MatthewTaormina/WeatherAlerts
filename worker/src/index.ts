import type { Env } from "./config.js";
import { fetchForecast } from "./ec.js";
import { pushNtfy } from "./notify.js";
import { handleRequest } from "./api.js";
import { buildBody } from "./bodies.js";
import { halfSpanMs, MODES, PERIODS, topicKey, topicName, type Mode, type Period } from "./topics.js";
import { shouldFireInterval } from "./schedule.js";
import {
  getAllTopicState,
  insertHourlySnapshots,
  insertSnapshots,
  latestHourlySnapshots,
  latestSnapshotsByDate,
  listActiveLocations,
  pruneOldSnapshots,
  setTopicState,
  type LocationRow,
  type SnapshotRow,
  type HourlySnapshotRow,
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

  // 1. Pull the latest forecast (daily + hourly).
  const forecast = await fetchForecast(env.EC_DATAMART_BASE, loc.province, loc.site_code, loc.timezone);

  // 2. Persist snapshots so /api/locations and admin endpoints can read fresh data.
  const dailyRows: SnapshotRow[] = forecast.days.map((d) => ({
    location_id: loc.id,
    forecast_date: d.forecast_date,
    high_temp: d.high_temp,
    low_temp: d.low_temp,
    rain_mm: d.rain_mm,
    snow_cm: d.snow_cm,
    rain_pop: d.rain_pop,
    snow_pop: d.snow_pop,
    frost_predicted: d.frost_predicted,
    humidex: d.humidex,
    wind_chill: d.wind_chill,
    humidity_pct: d.humidity_pct,
    wind_kph: d.wind_kph,
    wind_gust_kph: d.wind_gust_kph,
    wind_dir: d.wind_dir,
  }));
  await insertSnapshots(env.DB, nowIso, dailyRows);

  const hourlyRows: HourlySnapshotRow[] = forecast.hours.map((h) => ({
    location_id: loc.id,
    valid_at: h.valid_at,
    temp_c: h.temp_c,
    lop_pct: h.lop_pct,
    condition: h.condition,
    humidex: h.humidex,
    wind_chill: h.wind_chill,
    wind_kph: h.wind_kph,
    wind_gust_kph: h.wind_gust_kph,
    wind_dir: h.wind_dir,
  }));
  await insertHourlySnapshots(env.DB, nowIso, hourlyRows);

  // 3. Build body inputs once.
  const daily = await latestSnapshotsByDate(env.DB, loc.id);
  const hourly = await latestHourlySnapshots(env.DB, loc.id);
  const states = await getAllTopicState(env.DB, loc.id);

  // 4. Iterate all 14 (mode, period) combinations and push when due.
  for (const period of PERIODS) {
    const body = buildBody(period, { location: loc, daily, hourly, now });
    const fingerprint = await sha256(body);

    for (const mode of MODES) {
      const key = topicKey(mode, period);
      const state = states.get(key);
      const shouldFire = decideFire(mode, period, body, fingerprint, state, now, loc.timezone);
      if (!shouldFire) continue;

      const topic = topicName(env.TOPIC_PREFIX ?? "", loc.id, mode, period);
      try {
        await pushNtfy(env.NTFY_BASE_URL, topic, body, {
          title: `${loc.name}: ${labelFor(mode, period)}`,
          markdown: true,
          tags: [mode, period],
        });
      } catch (err) {
        console.error(`[${loc.id}] push ${topic} failed:`, err);
        continue;
      }
      await setTopicState(env.DB, loc.id, key, nowIso, fingerprint);
    }
  }

  // 5. Prune old snapshots.
  const retention = Number(env.SNAPSHOT_RETENTION_DAYS) || 14;
  await pruneOldSnapshots(env.DB, loc.id, retention);
}

function decideFire(
  mode: Mode,
  period: Period,
  _body: string,
  fingerprint: string,
  state: { last_pushed_at: string | null; last_fingerprint: string | null } | undefined,
  now: Date,
  timezone: string,
): boolean {
  if (mode === "interval") {
    if (!shouldFireInterval(period, now, timezone)) return false;
    // Don't re-fire within the same wall-clock hour.
    if (state?.last_pushed_at) {
      const sameHour = state.last_pushed_at.slice(0, 13) === now.toISOString().slice(0, 13);
      if (sameHour) return false;
    }
    return true;
  }
  // mode === "next"
  if (!state?.last_fingerprint) return true; // first ever push
  if (state.last_fingerprint !== fingerprint) return true; // content changed
  const lastMs = state.last_pushed_at ? Date.parse(state.last_pushed_at) : 0;
  if (now.getTime() - lastMs >= halfSpanMs(period)) return true; // half-span heartbeat
  return false;
}

function labelFor(mode: Mode, period: Period): string {
  return mode === "interval" ? `${period} update` : `next ${period}`;
}

async function sha256(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
