-- EC's forecast XML includes <pop units="%">N</pop> (probability of
-- precipitation) per period. Many days have a meaningful POP without any
-- committed accumulation (mm/cm), so the rain/snow detection needs to look at
-- both. Store the per-day max probability for each precip type.
ALTER TABLE forecast_snapshots ADD COLUMN rain_pop INTEGER NOT NULL DEFAULT 0;
ALTER TABLE forecast_snapshots ADD COLUMN snow_pop INTEGER NOT NULL DEFAULT 0;
