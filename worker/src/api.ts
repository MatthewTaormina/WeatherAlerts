import type { Env } from "./config.js";
import { listActiveLocations } from "./db.js";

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

  if (url.pathname === "/" || url.pathname === "/health") {
    return new Response("ok", { headers: CORS });
  }

  return new Response("not found", { status: 404, headers: CORS });
}
