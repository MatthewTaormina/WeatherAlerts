import type { HourlySnapshotRow, LocationRow, SnapshotRow } from "./db.js";
import type { Period } from "./topics.js";
import { localParts } from "./time.js";

export interface BodyInputs {
  location: LocationRow;
  daily: Map<string, SnapshotRow>;   // keyed by forecast_date (YYYY-MM-DD)
  hourly: HourlySnapshotRow[];        // sorted by valid_at asc
  now: Date;
}

export function buildBody(period: Period, inputs: BodyInputs): string {
  switch (period) {
    case "1hr":  return body1hr(inputs);
    case "3hr":  return body3hr(inputs);
    case "6hr":  return body6hr(inputs);
    case "12hr": return body12hr(inputs);
    case "1d":   return body1d(inputs);
    case "3d":   return body3d(inputs);
    case "7d":   return body7d(inputs);
  }
}

// ---------- hourly-based builders ----------

function body1hr({ location, hourly, now }: BodyInputs): string {
  const next = nextNHours(hourly, now, 1);
  if (!next.length) return `**${location.name} — next 1 hour**\n_no hourly data_`;
  const h = next[0]!;
  return [
    `**${location.name} — next 1 hour**`,
    `${hourLabel(h.valid_at, location.timezone)}: ${fmtTemp(h.temp_c)}, ${h.lop_pct}% precip`,
    h.condition ? `_${h.condition}_` : "",
  ].filter(Boolean).join("\n");
}

function body3hr(inputs: BodyInputs): string {
  return hourlyWindow(inputs, 3, "next 3 hours");
}

function body6hr(inputs: BodyInputs): string {
  return hourlyWindow(inputs, 6, "next 6 hours");
}

function body12hr(inputs: BodyInputs): string {
  return hourlyWindow(inputs, 12, "next 12 hours");
}

function hourlyWindow(
  { location, hourly, now }: BodyInputs,
  hours: number,
  title: string,
): string {
  const next = nextNHours(hourly, now, hours);
  if (!next.length) {
    return `**${location.name} — ${title}**\n_no hourly data_`;
  }
  const temps = next.map((h) => h.temp_c).filter((t): t is number => t != null);
  const minT = temps.length ? Math.min(...temps) : null;
  const maxT = temps.length ? Math.max(...temps) : null;
  const maxLop = Math.max(...next.map((h) => h.lop_pct));
  const lines: string[] = [];
  lines.push(`**${location.name} — ${title}**`);
  lines.push(`Temp ${fmtTemp(minT)}→${fmtTemp(maxT)} · max ${maxLop}% precip`);
  lines.push("");
  for (const h of next) {
    lines.push(`- ${hourLabel(h.valid_at, location.timezone)}: ${fmtTemp(h.temp_c)} · ${h.lop_pct}% · ${h.condition || "—"}`);
  }
  return lines.join("\n");
}

// ---------- daily/period-based builders ----------

function body1d({ location, daily, now }: BodyInputs): string {
  const today = localParts(now, location.timezone).localDate;
  const s = daily.get(today);
  if (!s) return `**${location.name} — today**\n_no forecast data_`;
  return `**${location.name} — today**\n${dayBlock(location.name, "today", today, s, true)}`;
}

function body3d(inputs: BodyInputs): string {
  return multiDayBody(inputs, 3, "next 3 days");
}

function body7d(inputs: BodyInputs): string {
  return multiDayBody(inputs, 7, "next 7 days");
}

function multiDayBody(
  { location, daily, now }: BodyInputs,
  days: number,
  title: string,
): string {
  const today = localParts(now, location.timezone).localDate;
  const dates = Array.from(daily.keys()).sort().filter((d) => d >= today).slice(0, days);
  if (!dates.length) {
    return `**${location.name} — ${title}**\n_no forecast data_`;
  }
  const lines: string[] = [];
  lines.push(`**${location.name} — ${title}**`);
  lines.push("");
  lines.push(`Rain: ${nextDailyOccurrence(dates, daily, "rain")}`);
  lines.push(`Snow: ${nextDailyOccurrence(dates, daily, "snow")}`);
  lines.push(`Frost: ${nextDailyOccurrence(dates, daily, "frost")}`);
  lines.push("");
  for (const d of dates) {
    const s = daily.get(d)!;
    lines.push(dayBlock(location.name, "", d, s, d === today));
    lines.push("");
  }
  return lines.join("\n").trimEnd();
}

function dayBlock(
  _name: string,
  _why: string,
  date: string,
  s: SnapshotRow,
  isToday: boolean,
): string {
  const label = isToday ? `Today (${date})` : `${weekday(date)} ${date}`;
  const parts: string[] = [];
  const t: string[] = [];
  if (s.high_temp != null) t.push(`High ${fmt(s.high_temp)}°C`);
  if (s.low_temp != null)  t.push(`Low ${fmt(s.low_temp)}°C`);
  if (t.length) parts.push(t.join(" · "));
  const rs = precipString(s.rain_pop, s.rain_mm, "mm");
  if (rs) parts.push(`Rain ${rs}`);
  const ss = precipString(s.snow_pop, s.snow_cm, "cm");
  if (ss) parts.push(`Snow ${ss}`);
  if (s.frost_predicted) parts.push("Frost expected");
  return `**${label}**\n${parts.length ? parts.join(" · ") : "_no data_"}`;
}

// ---------- helpers ----------

function nextNHours(hourly: HourlySnapshotRow[], now: Date, n: number): HourlySnapshotRow[] {
  const cutoff = now.toISOString();
  const upcoming = hourly.filter((h) => h.valid_at >= cutoff).slice(0, n);
  return upcoming;
}

function hourLabel(iso: string, timezone: string): string {
  const d = new Date(iso);
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    hour: "numeric",
    hour12: true,
  });
  return fmt.format(d);
}

function fmtTemp(t: number | null): string {
  return t == null ? "—" : `${Math.round(t)}°C`;
}

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function weekday(isoDate: string): string {
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const [y, m, d] = isoDate.split("-").map(Number);
  return days[new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay()]!;
}

const POP_REPORT_THRESHOLD = 30;

function precipString(pop: number, amount: number, unit: "mm" | "cm"): string {
  if (pop < POP_REPORT_THRESHOLD && amount <= 0) return "";
  const parts: string[] = [];
  if (pop > 0) parts.push(`${pop}% chance`);
  if (amount > 0) parts.push(`${fmt(amount)} ${unit}`);
  return parts.join(", ");
}

function nextDailyOccurrence(
  dates: string[],
  snaps: Map<string, SnapshotRow>,
  kind: "rain" | "snow" | "frost",
): string {
  for (const d of dates) {
    const s = snaps.get(d)!;
    if (kind === "rain" && (s.rain_pop >= POP_REPORT_THRESHOLD || s.rain_mm > 0)) {
      return `${weekday(d)} ${d} — ${precipString(s.rain_pop, s.rain_mm, "mm")}`;
    }
    if (kind === "snow" && (s.snow_pop >= POP_REPORT_THRESHOLD || s.snow_cm > 0)) {
      return `${weekday(d)} ${d} — ${precipString(s.snow_pop, s.snow_cm, "cm")}`;
    }
    if (kind === "frost" && s.frost_predicted) return `${weekday(d)} ${d}`;
  }
  return "none in window";
}
