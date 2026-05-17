import type { Env } from "./config.js";
import { latestSnapshotsByDate, listActiveLocations } from "./db.js";
import { fetchForecast } from "./ec.js";
import { pushNtfy } from "./notify.js";
import { buildSummaryMarkdown } from "./rollup.js";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET,OPTIONS",
  "access-control-allow-headers": "content-type",
};

export async function handleRequest(req: Request, env: Env): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });

  const url = new URL(req.url);

  if (url.pathname === "/api/locations" && req.method === "GET") {
    const locs = await listActiveLocations(env.DB);
    const payload = locs.map((l) => ({
      id: l.id,
      name: l.name,
      topics: {
        summary: `${l.ntfy_topic_base}-summary`,
        frost: `${l.ntfy_topic_base}-frost`,
        rain: `${l.ntfy_topic_base}-rain`,
        snow: `${l.ntfy_topic_base}-snow`,
      },
    }));
    return new Response(JSON.stringify(payload), {
      headers: { "content-type": "application/json", ...CORS },
    });
  }

  if (url.pathname === "/admin/test-summary" && req.method === "GET") {
    return handleTestSummary(url, env);
  }

  if (url.pathname === "/" || url.pathname === "/health") {
    return new Response("ok", { headers: CORS });
  }

  return new Response("not found", { status: 404, headers: CORS });
}

async function handleTestSummary(url: URL, env: Env): Promise<Response> {
  if (!env.ADMIN_TOKEN || url.searchParams.get("token") !== env.ADMIN_TOKEN) {
    return new Response("unauthorized", { status: 401, headers: CORS });
  }
  const slug = url.searchParams.get("location");
  if (!slug) return new Response("missing ?location=<slug>", { status: 400, headers: CORS });

  const locs = await listActiveLocations(env.DB);
  const loc = locs.find((l) => l.id === slug);
  if (!loc) return new Response(`unknown location '${slug}'`, { status: 404, headers: CORS });

  // Use the latest D1 snapshots if we have them; otherwise fetch fresh from EC.
  let byDate = await latestSnapshotsByDate(env.DB, loc.id);
  if (byDate.size === 0) {
    const forecast = await fetchForecast(env.EC_DATAMART_BASE, loc.province, loc.site_code);
    byDate = new Map(
      forecast.days.map((d) => [
        d.forecast_date,
        {
          location_id: loc.id,
          forecast_date: d.forecast_date,
          high_temp: d.high_temp,
          low_temp: d.low_temp,
          rain_mm: d.rain_mm,
          snow_cm: d.snow_cm,
          frost_predicted: d.frost_predicted,
        },
      ]),
    );
  }

  const md = buildSummaryMarkdown(loc, byDate, new Date());
  let ntfyStatus = "ok";
  try {
    await pushNtfy(env.NTFY_BASE_URL, `${loc.ntfy_topic_base}-summary`, md, {
      title: `${loc.name}: test summary`,
      tags: ["test_tube"],
    });
  } catch (err) {
    ntfyStatus = err instanceof Error ? err.message : String(err);
  }

  return new Response(md, {
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      "x-ntfy-status": ntfyStatus,
      ...CORS,
    },
  });
}
