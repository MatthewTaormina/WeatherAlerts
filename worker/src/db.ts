import type { ActiveAlertRow, SnapshotRow } from "./deltas.js";
import type { EventType } from "./config.js";

export interface LocationRow {
  id: string;              // slug, also primary key
  name: string;
  site_code: string;       // EC datamart site code, e.g. 's0000707'
  ntfy_topic_base: string;
  province: string;
  active: number;
}

export async function listActiveLocations(db: D1Database): Promise<LocationRow[]> {
  const { results } = await db
    .prepare("SELECT id, name, site_code, ntfy_topic_base, province, active FROM locations WHERE active = 1")
    .all<LocationRow>();
  return results ?? [];
}

export async function latestSnapshotsByDate(
  db: D1Database,
  locationId: string,
): Promise<Map<string, SnapshotRow>> {
  const { results } = await db
    .prepare(
      `SELECT location_id, forecast_date, high_temp, low_temp, rain_mm, snow_cm, frost_predicted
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

export async function openAlerts(db: D1Database, locationId: string): Promise<ActiveAlertRow[]> {
  const { results } = await db
    .prepare(
      `SELECT id, location_id, event_type, event_timestamp, last_notified_value
       FROM active_alerts
       WHERE location_id = ?1 AND status = 'active'`,
    )
    .bind(locationId)
    .all<ActiveAlertRow>();
  return results ?? [];
}

export async function insertSnapshots(
  db: D1Database,
  fetchedAt: string,
  rows: SnapshotRow[],
): Promise<void> {
  if (!rows.length) return;
  const stmt = db.prepare(
    `INSERT INTO forecast_snapshots
       (location_id, fetched_at, forecast_date, high_temp, low_temp, rain_mm, snow_cm, frost_predicted)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`,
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
        r.frost_predicted ? 1 : 0,
      ),
    ),
  );
}

export async function insertAlert(
  db: D1Database,
  locationId: string,
  eventType: EventType,
  eventTimestamp: string,
  value: string,
  now: string,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO active_alerts
         (location_id, event_type, event_timestamp, last_notified_value, status, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, 'active', ?5, ?5)
       ON CONFLICT(location_id, event_type, event_timestamp) WHERE status = 'active'
       DO NOTHING`,
    )
    .bind(locationId, eventType, eventTimestamp, value, now)
    .run();
}

export async function updateAlertValue(
  db: D1Database,
  alertId: number,
  value: string,
  now: string,
): Promise<void> {
  await db
    .prepare(
      `UPDATE active_alerts SET last_notified_value = ?1, updated_at = ?2 WHERE id = ?3`,
    )
    .bind(value, now, alertId)
    .run();
}

export async function clearStaleAlerts(db: D1Database, locationId: string, now: string): Promise<void> {
  // Mark alerts cleared once their event_timestamp is in the past.
  await db
    .prepare(
      `UPDATE active_alerts
         SET status = 'cleared', updated_at = ?2
       WHERE location_id = ?1 AND status = 'active' AND event_timestamp < ?2`,
    )
    .bind(locationId, now)
    .run();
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
}

export async function getLastSummary(db: D1Database, locationId: string): Promise<string | null> {
  const row = await db
    .prepare(`SELECT last_summary_uploaded FROM location_state WHERE location_id = ?1`)
    .bind(locationId)
    .first<{ last_summary_uploaded: string | null }>();
  return row?.last_summary_uploaded ?? null;
}

export async function setLastSummary(db: D1Database, locationId: string, when: string): Promise<void> {
  await db
    .prepare(
      `INSERT INTO location_state (location_id, last_summary_uploaded) VALUES (?1, ?2)
       ON CONFLICT(location_id) DO UPDATE SET last_summary_uploaded = excluded.last_summary_uploaded`,
    )
    .bind(locationId, when)
    .run();
}
