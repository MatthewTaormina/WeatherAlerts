import type { TopicKey } from "./topics.js";

export interface LocationRow {
  id: string;
  name: string;
  site_code: string;
  ntfy_topic_base: string;
  province: string;
  timezone: string;
  active: number;
}

export interface SnapshotRow {
  location_id: string;
  forecast_date: string;
  high_temp: number | null;
  low_temp: number | null;
  rain_mm: number;
  snow_cm: number;
  rain_pop: number;
  snow_pop: number;
  frost_predicted: boolean;
  humidex: number | null;
  wind_chill: number | null;
  humidity_pct: number | null;
  wind_kph: number | null;
  wind_gust_kph: number | null;
  wind_dir: string | null;
}

export interface HourlySnapshotRow {
  location_id: string;
  valid_at: string;
  temp_c: number | null;
  lop_pct: number;
  condition: string;
  humidex: number | null;
  wind_chill: number | null;
  wind_kph: number | null;
  wind_gust_kph: number | null;
  wind_dir: string | null;
}

// ---------- locations ----------

export async function listActiveLocations(db: D1Database): Promise<LocationRow[]> {
  const { results } = await db
    .prepare(
      "SELECT id, name, site_code, ntfy_topic_base, province, timezone, active FROM locations WHERE active = 1",
    )
    .all<LocationRow>();
  return results ?? [];
}

// ---------- daily forecast_snapshots ----------

export async function latestSnapshotsByDate(
  db: D1Database,
  locationId: string,
): Promise<Map<string, SnapshotRow>> {
  const { results } = await db
    .prepare(
      `SELECT location_id, forecast_date, high_temp, low_temp, rain_mm, snow_cm,
              rain_pop, snow_pop, frost_predicted,
              humidex, wind_chill, humidity_pct, wind_kph, wind_gust_kph, wind_dir
       FROM forecast_snapshots
       WHERE location_id = ?1
         AND id IN (
           SELECT MAX(id) FROM forecast_snapshots
           WHERE location_id = ?1 GROUP BY forecast_date
         )`,
    )
    .bind(locationId)
    .all<any>();
  const map = new Map<string, SnapshotRow>();
  for (const r of results ?? []) {
    map.set(r.forecast_date, { ...r, frost_predicted: !!r.frost_predicted });
  }
  return map;
}

export async function insertSnapshots(
  db: D1Database,
  fetchedAt: string,
  rows: SnapshotRow[],
): Promise<void> {
  if (!rows.length) return;
  const stmt = db.prepare(
    `INSERT INTO forecast_snapshots
       (location_id, fetched_at, forecast_date, high_temp, low_temp, rain_mm, snow_cm,
        rain_pop, snow_pop, frost_predicted,
        humidex, wind_chill, humidity_pct, wind_kph, wind_gust_kph, wind_dir)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)`,
  );
  await db.batch(
    rows.map((r) =>
      stmt.bind(
        r.location_id,
        fetchedAt,
        r.forecast_date,
        r.high_temp,
        r.low_temp,
        r.rain_mm,
        r.snow_cm,
        Math.round(r.rain_pop),
        Math.round(r.snow_pop),
        r.frost_predicted ? 1 : 0,
        r.humidex,
        r.wind_chill,
        r.humidity_pct,
        r.wind_kph,
        r.wind_gust_kph,
        r.wind_dir,
      ),
    ),
  );
}

export async function pruneOldSnapshots(
  db: D1Database,
  locationId: string,
  retentionDays: number,
): Promise<void> {
  const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000).toISOString();
  await db
    .prepare(`DELETE FROM forecast_snapshots WHERE location_id = ?1 AND fetched_at < ?2`)
    .bind(locationId, cutoff)
    .run();
  await db
    .prepare(`DELETE FROM hourly_snapshots WHERE location_id = ?1 AND fetched_at < ?2`)
    .bind(locationId, cutoff)
    .run();
}

// ---------- hourly_snapshots ----------

export async function insertHourlySnapshots(
  db: D1Database,
  fetchedAt: string,
  rows: HourlySnapshotRow[],
): Promise<void> {
  if (!rows.length) return;
  const stmt = db.prepare(
    `INSERT INTO hourly_snapshots
       (location_id, fetched_at, valid_at, temp_c, lop_pct, condition,
        humidex, wind_chill, wind_kph, wind_gust_kph, wind_dir)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)`,
  );
  await db.batch(
    rows.map((r) =>
      stmt.bind(
        r.location_id,
        fetchedAt,
        r.valid_at,
        r.temp_c,
        r.lop_pct,
        r.condition,
        r.humidex,
        r.wind_chill,
        r.wind_kph,
        r.wind_gust_kph,
        r.wind_dir,
      ),
    ),
  );
}

export async function latestHourlySnapshots(
  db: D1Database,
  locationId: string,
): Promise<HourlySnapshotRow[]> {
  const { results } = await db
    .prepare(
      `SELECT location_id, valid_at, temp_c, lop_pct, condition,
              humidex, wind_chill, wind_kph, wind_gust_kph, wind_dir
       FROM hourly_snapshots
       WHERE location_id = ?1
         AND id IN (
           SELECT MAX(id) FROM hourly_snapshots
           WHERE location_id = ?1 GROUP BY valid_at
         )
       ORDER BY valid_at ASC`,
    )
    .bind(locationId)
    .all<HourlySnapshotRow>();
  return results ?? [];
}

// ---------- topic_state ----------

export interface TopicStateRow {
  location_id: string;
  topic_key: TopicKey;
  last_pushed_at: string | null;
  last_fingerprint: string | null;
}

export async function getAllTopicState(
  db: D1Database,
  locationId: string,
): Promise<Map<TopicKey, TopicStateRow>> {
  const { results } = await db
    .prepare(
      `SELECT location_id, topic_key, last_pushed_at, last_fingerprint
       FROM topic_state WHERE location_id = ?1`,
    )
    .bind(locationId)
    .all<TopicStateRow>();
  const map = new Map<TopicKey, TopicStateRow>();
  for (const r of results ?? []) map.set(r.topic_key, r);
  return map;
}

export async function setTopicState(
  db: D1Database,
  locationId: string,
  topicKeyValue: TopicKey,
  pushedAt: string,
  fingerprint: string,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO topic_state (location_id, topic_key, last_pushed_at, last_fingerprint)
       VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT(location_id, topic_key) DO UPDATE SET
         last_pushed_at = excluded.last_pushed_at,
         last_fingerprint = excluded.last_fingerprint`,
    )
    .bind(locationId, topicKeyValue, pushedAt, fingerprint)
    .run();
}
