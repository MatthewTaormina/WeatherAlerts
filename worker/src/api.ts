import type { Env } from "./config.js";
import {
  latestHourlySnapshots,
  latestSnapshotsByDate,
  listActiveLocations,
} from "./db.js";
import { fetchForecast } from "./ec.js";
import { pushNtfy } from "./notify.js";
import { buildBody } from "./bodies.js";
import { MODES, PERIODS, topicName, type Mode, type Period } from "./topics.js";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET,OPTIONS",
  "access-control-allow-headers": "content-type",
};

export async function handleRequest(req: Request, env: Env): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });

  const url = new URL(req.url);

  if (url.pathname === "/api/locations" && req.method === "GET") {
    const prefix = env.TOPIC_PREFIX ?? "";
    const locs = await listActiveLocations(env.DB);
    const payload = locs.map((l) => {
      const topics: Record<Mode, Record<Period, string>> = {
        interval: {} as Record<Period, string>,
        next: {} as Record<Period, string>,
      };
      for (const mode of MODES) {
        for (const period of PERIODS) {
          topics[mode][period] = topicName(prefix, l.id, mode, period);
        }
      }
      return { id: l.id, name: l.name, topics };
    });
    return new Response(JSON.stringify(payload), {
      headers: { "content-type": "application/json", ...CORS },
    });
  }

  if (url.pathname === "/admin/test-bucket" && req.method === "GET") {
    return handleTestBucket(url, env);
  }

  if (url.pathname.startsWith("/archive/") && req.method === "GET") {
    return handleArchive(url, env);
  }

  if (url.pathname === "/" || url.pathname === "/health") {
    return new Response("ok", { headers: CORS });
  }

  return new Response("not found", { status: 404, headers: CORS });
}

async function handleTestBucket(url: URL, env: Env): Promise<Response> {
  if (!env.ADMIN_TOKEN || url.searchParams.get("token") !== env.ADMIN_TOKEN) {
    return new Response("unauthorized", { status: 401, headers: CORS });
  }
  const slug = url.searchParams.get("location");
  const mode = url.searchParams.get("mode") as Mode | null;
  const period = url.searchParams.get("period") as Period | null;
  if (!slug) return new Response("missing ?location=<slug>", { status: 400, headers: CORS });
  if (!mode || !MODES.includes(mode)) {
    return new Response(`mode must be one of: ${MODES.join("|")}`, { status: 400, headers: CORS });
  }
  if (!period || !PERIODS.includes(period)) {
    return new Response(`period must be one of: ${PERIODS.join("|")}`, { status: 400, headers: CORS });
  }

  const locs = await listActiveLocations(env.DB);
  const loc = locs.find((l) => l.id === slug);
  if (!loc) return new Response(`unknown location '${slug}'`, { status: 404, headers: CORS });

  // Use D1 snapshots if present; otherwise fetch fresh from EC so the endpoint
  // works on a clean database.
  let daily = await latestSnapshotsByDate(env.DB, loc.id);
  let hourly = await latestHourlySnapshots(env.DB, loc.id);
  if (daily.size === 0 || hourly.length === 0) {
    const forecast = await fetchForecast(env.EC_DATAMART_BASE, loc.province, loc.site_code, loc.timezone);
    if (daily.size === 0) {
      daily = new Map(
        forecast.days.map((d) => [
          d.forecast_date,
          {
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
          },
        ]),
      );
    }
    if (hourly.length === 0) {
      hourly = forecast.hours.map((h) => ({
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
    }
  }

  const body = buildBody(period, { location: loc, daily, hourly, now: new Date() });
  const topic = topicName(env.TOPIC_PREFIX ?? "", loc.id, mode, period);

  let ntfyStatus = "ok";
  try {
    await pushNtfy(env.NTFY_BASE_URL, topic, body, {
      title: `${loc.name}: ${mode === "interval" ? `${period} update` : `next ${period}`} [test]`,
      markdown: true,
      tags: [mode, period, "test_tube"],
    });
  } catch (err) {
    ntfyStatus = err instanceof Error ? err.message : String(err);
  }

  return new Response(body, {
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      "x-ntfy-status": ntfyStatus,
      "x-topic": topic,
      ...CORS,
    },
  });
}

async function handleArchive(url: URL, env: Env): Promise<Response> {
  if (!env.ARCHIVE) {
    return new Response("R2 archive not configured", { status: 503, headers: CORS });
  }
  const key = decodeURIComponent(url.pathname.slice("/archive/".length));
  if (!key || key.includes("..")) {
    return new Response("bad key", { status: 400, headers: CORS });
  }
  const obj = await env.ARCHIVE.get(key);
  if (!obj) return new Response("not found", { status: 404, headers: CORS });
  return new Response(obj.body, {
    headers: {
      "content-type": obj.httpMetadata?.contentType ?? "text/markdown; charset=utf-8",
      ...CORS,
    },
  });
}
