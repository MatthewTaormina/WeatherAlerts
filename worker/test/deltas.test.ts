import { describe, it, expect } from "vitest";
import { detect, type SnapshotRow, type ActiveAlertRow } from "../src/deltas.js";
import type { DailyForecast } from "../src/ec.js";

function day(overrides: Partial<DailyForecast>): DailyForecast {
  return {
    forecast_date: "2026-05-18",
    high_temp: 12,
    low_temp: 5,
    rain_mm: 0,
    snow_cm: 0,
    frost_predicted: false,
    text_summary: "",
    ...overrides,
  };
}

describe("detect", () => {
  it("emits a new rain event when no open alert exists", () => {
    const res = detect("on-118", [day({ rain_mm: 8 })], new Map(), []);
    expect(res.newEvents).toHaveLength(1);
    expect(res.newEvents[0]!.event_type).toBe("rain");
    expect(res.newEvents[0]!.value).toBe("8.0 mm");
    expect(res.corrections).toHaveLength(0);
  });

  it("emits a frost event when frost_predicted", () => {
    const res = detect("on-118", [day({ frost_predicted: true, low_temp: -1 })], new Map(), []);
    expect(res.newEvents.map((e) => e.event_type)).toEqual(["frost"]);
  });

  it("does not duplicate an event when an active alert already covers it", () => {
    const alerts: ActiveAlertRow[] = [
      {
        id: 1,
        location_id: "on-118",
        event_type: "rain",
        event_timestamp: "2026-05-18T12:00:00Z",
        last_notified_value: "8.0 mm",
      },
    ];
    const prev = new Map<string, SnapshotRow>([
      [
        "2026-05-18",
        {
          location_id: "on-118",
          forecast_date: "2026-05-18",
          high_temp: 12,
          low_temp: 5,
          rain_mm: 8,
          snow_cm: 0,
          frost_predicted: false,
        },
      ],
    ]);
    const res = detect("on-118", [day({ rain_mm: 8 })], prev, alerts);
    expect(res.newEvents).toHaveLength(0);
    expect(res.corrections).toHaveLength(0);
  });

  it("emits a correction when rain shifts past the threshold", () => {
    const alerts: ActiveAlertRow[] = [
      {
        id: 7,
        location_id: "on-118",
        event_type: "rain",
        event_timestamp: "2026-05-18T12:00:00Z",
        last_notified_value: "5.0 mm",
      },
    ];
    const prev = new Map<string, SnapshotRow>([
      [
        "2026-05-18",
        {
          location_id: "on-118",
          forecast_date: "2026-05-18",
          high_temp: 12,
          low_temp: 5,
          rain_mm: 5,
          snow_cm: 0,
          frost_predicted: false,
        },
      ],
    ]);
    const res = detect("on-118", [day({ rain_mm: 12 })], prev, alerts);
    expect(res.corrections).toHaveLength(1);
    expect(res.corrections[0]!.alert_id).toBe(7);
    expect(res.corrections[0]!.new_value).toBe("12.0 mm");
  });

  it("does not emit a correction for a tiny shift below threshold", () => {
    const alerts: ActiveAlertRow[] = [
      {
        id: 7,
        location_id: "on-118",
        event_type: "rain",
        event_timestamp: "2026-05-18T12:00:00Z",
        last_notified_value: "5.0 mm",
      },
    ];
    const prev = new Map<string, SnapshotRow>([
      [
        "2026-05-18",
        {
          location_id: "on-118",
          forecast_date: "2026-05-18",
          high_temp: 12,
          low_temp: 5,
          rain_mm: 5,
          snow_cm: 0,
          frost_predicted: false,
        },
      ],
    ]);
    const res = detect("on-118", [day({ rain_mm: 6 })], prev, alerts);
    expect(res.corrections).toHaveLength(0);
  });

  it("always emits a snapshot per day", () => {
    const res = detect("on-118", [day({}), day({ forecast_date: "2026-05-19" })], new Map(), []);
    expect(res.snapshots).toHaveLength(2);
  });
});
