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
  const parts: string[] = [`${hourLabel(h.valid_at, location.timezone)}: ${tempWithFeel(h.temp_c, h.humidex, h.wind_chill)}`];
  parts.push(`${h.lop_pct}% precip`);
  const w = windString(h.wind_kph, h.wind_gust_kph, h.wind_dir);
  if (w) parts.push(w);
  return [
    `**${location.name} — next 1 hour**`,
    parts.join(", "),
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
  const maxWind = next.reduce((m, h) => Math.max(m, h.wind_kph ?? 0), 0);
  const headlineParts: string[] = [`Temp ${fmtTemp(minT)}→${fmtTemp(maxT)}`, `max ${maxLop}% precip`];
  if (maxWind > 0) headlineParts.push(`max wind ${maxWind} km/h`);
  const lines: string[] = [];
  lines.push(`**${location.name} — ${title}**`);
  lines.push(headlineParts.join(" · "));
  lines.push("");
  for (const h of next) {
    const segs: string[] = [
      hourLabel(h.valid_at, location.timezone),
      tempWithFeel(h.temp_c, h.humidex, h.wind_chill),
      `${h.lop_pct}%`,
    ];
    const w = windString(h.wind_kph, h.wind_gust_kph, h.wind_dir);
    if (w) segs.push(w);
    segs.push(h.condition || "—");
    lines.push(`- ${segs[0]}: ${segs.slice(1).join(" · ")}`);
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
  const line1: string[] = [];
  const t: string[] = [];
  if (s.high_temp != null) t.push(`High ${fmt(s.high_temp)}°C`);
  if (s.low_temp != null)  t.push(`Low ${fmt(s.low_temp)}°C`);
  if (t.length) line1.push(t.join(" · "));
  if (s.humidex != null) line1.push(`Humidex ${Math.round(s.humidex)}`);
  if (s.wind_chill != null) line1.push(`Wind chill ${Math.round(s.wind_chill)}`);
  if (s.humidity_pct != null) line1.push(`Humidity ${s.humidity_pct}%`);
  const w = windString(s.wind_kph, s.wind_gust_kph, s.wind_dir);
  if (w) line1.push(w);

  const line2: string[] = [];
  const rs = precipString(s.rain_pop, s.rain_mm, "mm");
  if (rs) line2.push(`Rain ${rs}`);
  const ss = precipString(s.snow_pop, s.snow_cm, "cm");
  if (ss) line2.push(`Snow ${ss}`);
  if (s.frost_predicted) line2.push("Frost expected");

  const lines = [line1.length ? line1.join(" · ") : "_no data_"];
  if (line2.length) lines.push(line2.join(" · "));
  return `**${label}**\n${lines.join("\n")}`;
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

function tempWithFeel(t: number | null, humidex: number | null, windChill: number | null): string {
  const base = fmtTemp(t);
  const feel = humidex ?? windChill;
  if (feel == null || t == null || Math.round(feel) === Math.round(t)) return base;
  return `${base} (feels ${Math.round(feel)}°C)`;
}

function windString(speed: number | null, gust: number | null, dir: string | null): string {
  if (speed == null || speed <= 0) return "";
  const parts: string[] = [`Wind ${dir ?? ""} ${speed} km/h`.replace(/\s+/g, " ").trim()];
  if (gust != null && gust > 0) parts.push(`gusts ${gust} km/h`);
  return parts.join(", ");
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
