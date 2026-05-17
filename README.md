# WeatherAlerts

Hourly, multi-location forward-looking weather alerting on Cloudflare.

A Cloudflare Worker polls Environment Canada forecasts for each monitored city,
tracks state in D1, pushes per-city notifications via [ntfy.sh](https://ntfy.sh)
when new frost / rain / snow events appear (or shift materially), and archives a
daily Markdown summary to R2. A minimal Cloudflare Pages site lets users
discover the subscription topics.

## Layout

- `worker/` — TypeScript Cloudflare Worker (cron + `/api/locations`).
- `worker/migrations/` — D1 schema and seed locations.
- `web/` — static HTML/JS frontend for Cloudflare Pages.

## Setup

```sh
cd worker
npm install

# create resources
npx wrangler d1 create weather_alerts          # paste the id into wrangler.toml
npx wrangler r2 bucket create weather-archive

# apply schema + seed locally then remotely
npm run migrate:local
npm run migrate:remote

# develop
npm run dev                                    # local Worker + D1
curl 'http://localhost:8787/__scheduled?cron=0+*+*+*+*'   # trigger one cycle

npm test                                       # unit tests

# deploy
npm run deploy
```

Frontend: edit `API_BASE` in `web/app.js` to point at your deployed Worker, then
`npx wrangler pages deploy web/`.

## Adding cities

Seed locations live in `worker/migrations/0002_seed_locations.sql`. Each row:

- `id` — slug used in URLs, R2 keys, and as the primary key (e.g. `oshawa`).
- `site_code` — EC datamart citypage code (e.g. `s0000707`). Look it up in
  [`site_list_en.geojson`](https://collaboration.cmc.ec.gc.ca/cmc/cmos/public_doc/msc-data/citypage-weather/site_list_en.geojson).
- `ntfy_topic_base` — `<prov>-<city>`, e.g. `on-oshawa`. Subtopics are
  `-frost`, `-rain`, `-snow`, `-summary`.
- `province` — two-letter EC code used in the datamart URL path.

Two locations may share a `site_code` when EC doesn't publish a separate
forecast (e.g. Ajax → Pickering's `s0000710`). Topics stay independent so
subscribers pick their own town.

The initial seed covers Durham Region (Oshawa, Whitby, Pickering, Ajax). Add
new cities by writing a follow-up migration (e.g. `0003_add_gta.sql`) rather
than editing `0002` after deploy.

Topics on public ntfy.sh are guessable — anyone can subscribe or publish. If
that becomes a problem, add a unique prefix to each `ntfy_topic_base`.

## Tunables

Correction thresholds live in `worker/src/config.ts`:
temp ±3 °C, rain ±5 mm, snow ±2 cm, frost on any flip.
