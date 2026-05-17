-- locations.id is the slug (URL/topic/R2-safe). site_code is the EC datamart
-- code (filename stem, e.g. 's0000707'); it's NOT unique because some
-- municipalities share a forecast site (e.g. Ajax folds into Pickering).
CREATE TABLE locations (
  id              TEXT PRIMARY KEY,
  name            TEXT NOT NULL,
  site_code       TEXT NOT NULL,
  ntfy_topic_base TEXT NOT NULL,
  province        TEXT NOT NULL,
  active          INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX idx_locations_site ON locations(site_code);

CREATE TABLE forecast_snapshots (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  location_id     TEXT NOT NULL REFERENCES locations(id),
  fetched_at      TEXT NOT NULL,
  forecast_date   TEXT NOT NULL,
  high_temp       REAL,
  low_temp        REAL,
  rain_mm         REAL,
  snow_cm         REAL,
  frost_predicted INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_snap_loc_date
  ON forecast_snapshots(location_id, forecast_date, fetched_at DESC);

CREATE TABLE active_alerts (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  location_id         TEXT NOT NULL REFERENCES locations(id),
  event_type          TEXT NOT NULL CHECK (event_type IN ('frost','rain','snow')),
  event_timestamp     TEXT NOT NULL,
  last_notified_value TEXT NOT NULL,
  status              TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','cleared')),
  created_at          TEXT NOT NULL,
  updated_at          TEXT NOT NULL
);
CREATE UNIQUE INDEX idx_alerts_open
  ON active_alerts(location_id, event_type, event_timestamp)
  WHERE status = 'active';

CREATE TABLE location_state (
  location_id           TEXT PRIMARY KEY REFERENCES locations(id),
  last_summary_uploaded TEXT
);
