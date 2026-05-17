import { THRESHOLDS, type EventType } from "./config.js";
import type { DailyForecast } from "./ec.js";

export interface SnapshotRow {
  location_id: string;
  forecast_date: string;
  high_temp: number | null;
  low_temp: number | null;
  rain_mm: number;
  snow_cm: number;
  frost_predicted: boolean;
}

export interface ActiveAlertRow {
  id: number;
  location_id: string;
  event_type: EventType;
  event_timestamp: string;
  last_notified_value: string;
}

export interface NewEvent {
  event_type: EventType;
  event_timestamp: string; // forecast_date as ISO timestamp at noon UTC
  value: string;
  message: string;
}

export interface Correction {
  alert_id: number;
  event_type: EventType;
  event_timestamp: string;
  previous_value: string;
  new_value: string;
  message: string;
}

export interface DeltaResult {
  newEvents: NewEvent[];
  corrections: Correction[];
  snapshots: SnapshotRow[];
}

export function detect(
  locationId: string,
  freshDays: DailyForecast[],
  latestByDate: Map<string, SnapshotRow>,
  openAlerts: ActiveAlertRow[],
): DeltaResult {
  const newEvents: NewEvent[] = [];
  const corrections: Correction[] = [];
  const snapshots: SnapshotRow[] = [];

  const alertByKey = new Map<string, ActiveAlertRow>();
  for (const a of openAlerts) {
    alertByKey.set(`${a.event_type}|${a.event_timestamp}`, a);
  }

  for (const day of freshDays) {
    const snap: SnapshotRow = {
      location_id: locationId,
      forecast_date: day.forecast_date,
      high_temp: day.high_temp,
      low_temp: day.low_temp,
      rain_mm: day.rain_mm,
      snow_cm: day.snow_cm,
      frost_predicted: day.frost_predicted,
    };
    snapshots.push(snap);

    const eventTs = `${day.forecast_date}T12:00:00Z`;
    const prev = latestByDate.get(day.forecast_date);

    // Frost
    if (day.frost_predicted) {
      const key = `frost|${eventTs}`;
      const existingAlert = alertByKey.get(key);
      if (!existingAlert) {
        newEvents.push({
          event_type: "frost",
          event_timestamp: eventTs,
          value: `low ${day.low_temp ?? "?"}°C`,
          message: `Frost expected ${day.forecast_date} (low ${day.low_temp ?? "?"}°C)`,
        });
      } else if (prev && prev.frost_predicted !== day.frost_predicted) {
        corrections.push({
          alert_id: existingAlert.id,
          event_type: "frost",
          event_timestamp: eventTs,
          previous_value: existingAlert.last_notified_value,
          new_value: `low ${day.low_temp ?? "?"}°C`,
          message: `Correction: frost forecast updated for ${day.forecast_date}`,
        });
      }
    }

    // Rain
    if (day.rain_mm > 0) {
      const key = `rain|${eventTs}`;
      const existingAlert = alertByKey.get(key);
      const value = `${day.rain_mm.toFixed(1)} mm`;
      if (!existingAlert) {
        newEvents.push({
          event_type: "rain",
          event_timestamp: eventTs,
          value,
          message: `Rain expected ${day.forecast_date}: ${value}`,
        });
      } else {
        const prevAmount = parseLeadingNumber(existingAlert.last_notified_value);
        if (prevAmount != null && Math.abs(day.rain_mm - prevAmount) >= THRESHOLDS.rainMm) {
          corrections.push({
            alert_id: existingAlert.id,
            event_type: "rain",
            event_timestamp: eventTs,
            previous_value: existingAlert.last_notified_value,
            new_value: value,
            message: `Correction: rain ${day.forecast_date} now ${value} (was ${existingAlert.last_notified_value})`,
          });
        }
      }
    }

    // Snow
    if (day.snow_cm > 0) {
      const key = `snow|${eventTs}`;
      const existingAlert = alertByKey.get(key);
      const value = `${day.snow_cm.toFixed(1)} cm`;
      if (!existingAlert) {
        newEvents.push({
          event_type: "snow",
          event_timestamp: eventTs,
          value,
          message: `Snow expected ${day.forecast_date}: ${value}`,
        });
      } else {
        const prevAmount = parseLeadingNumber(existingAlert.last_notified_value);
        if (prevAmount != null && Math.abs(day.snow_cm - prevAmount) >= THRESHOLDS.snowCm) {
          corrections.push({
            alert_id: existingAlert.id,
            event_type: "snow",
            event_timestamp: eventTs,
            previous_value: existingAlert.last_notified_value,
            new_value: value,
            message: `Correction: snow ${day.forecast_date} now ${value} (was ${existingAlert.last_notified_value})`,
          });
        }
      }
    }
  }

  return { newEvents, corrections, snapshots };
}

function parseLeadingNumber(s: string): number | null {
  const m = s.match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
}
