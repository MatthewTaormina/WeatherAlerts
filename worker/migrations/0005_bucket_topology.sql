-- Bucket-based notification topology: replaces per-event topics
-- (frost/rain/snow/summary) with time-window topics (interval-N / next-N).

-- One row per (location, topic_key) for change-detection and dedup-by-schedule.
-- topic_key examples: 'interval-6hr', 'next-1d', 'next-7d'.
CREATE TABLE topic_state (
  location_id      TEXT NOT NULL REFERENCES locations(id),
  topic_key        TEXT NOT NULL,
  last_pushed_at   TEXT,
  last_fingerprint TEXT,
  PRIMARY KEY (location_id, topic_key)
);

-- Per-hour forecast (24h horizon from EC's <hourlyForecastGroup>), refreshed
-- each cron run. Backs the 1hr/3hr/6hr/12hr body builders.
CREATE TABLE hourly_snapshots (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  location_id  TEXT NOT NULL REFERENCES locations(id),
  fetched_at   TEXT NOT NULL,
  valid_at     TEXT NOT NULL,
  temp_c       REAL,
  lop_pct      INTEGER NOT NULL DEFAULT 0,
  condition    TEXT
);
CREATE INDEX idx_hourly_loc_valid ON hourly_snapshots(location_id, valid_at, fetched_at DESC);

-- Drop legacy event-tracking tables — their roles fold into topic_state.
DROP TABLE active_alerts;
DROP TABLE location_state;
