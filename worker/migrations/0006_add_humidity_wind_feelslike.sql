-- Additional fields surfaced from the EC citypage XML:
--   humidex / wind_chill: "feels like" (only one is populated per period).
--   humidity_pct: relative humidity (daily only; EC doesn't publish per-hour).
--   wind_kph / wind_gust_kph / wind_dir: prominent wind for the period.
ALTER TABLE forecast_snapshots ADD COLUMN humidex       REAL;
ALTER TABLE forecast_snapshots ADD COLUMN wind_chill    REAL;
ALTER TABLE forecast_snapshots ADD COLUMN humidity_pct  INTEGER;
ALTER TABLE forecast_snapshots ADD COLUMN wind_kph      INTEGER;
ALTER TABLE forecast_snapshots ADD COLUMN wind_gust_kph INTEGER;
ALTER TABLE forecast_snapshots ADD COLUMN wind_dir      TEXT;

ALTER TABLE hourly_snapshots ADD COLUMN humidex       REAL;
ALTER TABLE hourly_snapshots ADD COLUMN wind_chill    REAL;
ALTER TABLE hourly_snapshots ADD COLUMN wind_kph      INTEGER;
ALTER TABLE hourly_snapshots ADD COLUMN wind_gust_kph INTEGER;
ALTER TABLE hourly_snapshots ADD COLUMN wind_dir      TEXT;
