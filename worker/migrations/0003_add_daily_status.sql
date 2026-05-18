-- Per-location timezone (used to schedule the 7am-local daily status push).
-- Defaults to America/Toronto since all current cities are in Ontario.
ALTER TABLE locations ADD COLUMN timezone TEXT NOT NULL DEFAULT 'America/Toronto';

-- Date (YYYY-MM-DD in local time) the daily status was last pushed for this
-- location. Lets the hourly cron skip duplicate sends within the same local day.
ALTER TABLE location_state ADD COLUMN last_daily_status_date TEXT;
