import { describe, it, expect } from "vitest";
import { buildBody } from "../src/bodies.js";
import type { HourlySnapshotRow, LocationRow, SnapshotRow } from "../src/db.js";

const loc: LocationRow = {
  id: "ajax",
  name: "Ajax",
  site_code: "s0000710",
  ntfy_topic_base: "on-ajax",
  province: "ON",
  timezone: "America/Toronto",
  active: 1,
};

function hour(valid_at: string, temp_c: number, lop_pct: number, condition: string): HourlySnapshotRow {
  return {
    location_id: loc.id,
    valid_at,
    temp_c,
    lop_pct,
    condition,
    humidex: null,
    wind_chill: null,
    wind_kph: null,
    wind_gust_kph: null,
    wind_dir: null,
  };
}

function day(d: string, hi: number, lo: number, rainPop = 0, rainMm = 0, frost = false): SnapshotRow {
  return {
    location_id: loc.id,
    forecast_date: d,
    high_temp: hi,
    low_temp: lo,
    rain_mm: rainMm,
    snow_cm: 0,
    rain_pop: rainPop,
    snow_pop: 0,
    frost_predicted: frost,
    humidex: null,
    wind_chill: null,
    humidity_pct: null,
    wind_kph: null,
    wind_gust_kph: null,
    wind_dir: null,
  };
}

describe("buildBody", () => {
  const now = new Date("2026-05-18T15:00:00Z"); // 11am EDT Monday

  it("1hr summarises the next hour", () => {
    const hourly = [
      hour("2026-05-18T15:00:00Z", 22, 10, "Mainly sunny"),
      hour("2026-05-18T16:00:00Z", 23, 20, "Clouds"),
    ];
    const body = buildBody("1hr", { location: loc, daily: new Map(), hourly, now });
    expect(body).toContain("**Ajax — next 1 hour**");
    expect(body).toContain("22°C, 10% precip");
    expect(body).toContain("Mainly sunny");
  });

  it("6hr summarises the next 6 hours with min/max/peak-precip", () => {
    const hourly = Array.from({ length: 8 }, (_, i) =>
      hour(`2026-05-18T${String(15 + i).padStart(2, "0")}:00:00Z`, 20 + i, i * 5, "—"),
    );
    const body = buildBody("6hr", { location: loc, daily: new Map(), hourly, now });
    expect(body).toContain("**Ajax — next 6 hours**");
    expect(body).toContain("Temp 20°C→25°C");
    expect(body).toMatch(/max 25% precip/);
  });

  it("1d uses today's daily snapshot", () => {
    const daily = new Map<string, SnapshotRow>([
      ["2026-05-18", day("2026-05-18", 25, 14, 60, 5)],
    ]);
    const body = buildBody("1d", { location: loc, daily, hourly: [], now });
    expect(body).toContain("Today (2026-05-18)");
    expect(body).toContain("High 25°C · Low 14°C");
    expect(body).toContain("Rain 60% chance, 5 mm");
  });

  it("7d lists every available day in window with headline", () => {
    const daily = new Map<string, SnapshotRow>();
    for (let i = 0; i < 7; i++) {
      const d = new Date(Date.UTC(2026, 4, 18 + i)).toISOString().slice(0, 10);
      daily.set(d, day(d, 20 + i, 10 + i, i === 2 ? 70 : 0));
    }
    const body = buildBody("7d", { location: loc, daily, hourly: [], now });
    expect(body).toContain("**Ajax — next 7 days**");
    expect(body).toContain("Rain: Wed 2026-05-20 — 70% chance");
    expect(body).toContain("Snow: none in window");
  });
});
