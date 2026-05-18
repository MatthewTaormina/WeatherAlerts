import { XMLParser } from "fast-xml-parser";
import { addLocalDays, localParts } from "./time.js";

export interface DailyForecast {
  forecast_date: string; // YYYY-MM-DD (local Canada day)
  high_temp: number | null;
  low_temp: number | null;
  rain_mm: number;
  snow_cm: number;
  rain_pop: number;  // max probability of rain across periods on this day, 0-100
  snow_pop: number;  // max probability of snow across periods on this day, 0-100
  frost_predicted: boolean;
  humidex: number | null;
  wind_chill: number | null;
  humidity_pct: number | null;
  wind_kph: number | null;
  wind_gust_kph: number | null;
  wind_dir: string | null;
  text_summary: string;
}

export interface HourlyForecast {
  valid_at: string;       // ISO8601 UTC, on the hour
  temp_c: number | null;
  lop_pct: number;        // 0-100
  condition: string;
  humidex: number | null;
  wind_chill: number | null;
  wind_kph: number | null;
  wind_gust_kph: number | null;
  wind_dir: string | null;
}

export interface SiteForecast {
  site_code: string;
  fetched_at: string;
  days: DailyForecast[];
  hours: HourlyForecast[];
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  parseAttributeValue: true,
  parseTagValue: true,
});

// The EC datamart is a "hot folder" structure: each UTC hour, files are dropped
// into /today/citypage_weather/<PROV>/<HH>/ with timestamped filenames:
//   <YYYYMMDD>T<HHMMSS.sss>Z_MSC_CitypageWeather_<SITE>_en.xml
// There is no stable per-site URL — we list the directory, pick the latest
// matching file, and fall back to the previous hour if the current one is empty
// (uploads can lag a few minutes after the hour rolls over).
export async function fetchForecast(
  base: string,
  province: string,
  siteCode: string,
  timezone: string,
  fetchImpl: typeof fetch = fetch,
): Promise<SiteForecast> {
  const prov = province.toUpperCase();
  const now = new Date();

  for (let offset = 0; offset < 3; offset++) {
    const at = new Date(now.getTime() - offset * 60 * 60 * 1000);
    const hh = at.toISOString().slice(11, 13);
    const dirUrl = `${base}/${prov}/${hh}/`;
    const filename = await findLatestFilename(dirUrl, siteCode, fetchImpl);
    if (!filename) continue;
    const fileUrl = `${dirUrl}${filename}`;
    const res = await fetchImpl(fileUrl, { headers: { "user-agent": "WeatherAlerts/0.1" } });
    if (!res.ok) continue;
    const xml = await res.text();
    return parseForecast(xml, siteCode, timezone);
  }

  throw new Error(`EC: no forecast found for ${prov}/${siteCode} in last 3 hours`);
}

async function findLatestFilename(
  dirUrl: string,
  siteCode: string,
  fetchImpl: typeof fetch,
): Promise<string | null> {
  const res = await fetchImpl(dirUrl, { headers: { "user-agent": "WeatherAlerts/0.1" } });
  if (!res.ok) return null;
  const html = await res.text();
  // Match: href="20260517T160057.972Z_MSC_CitypageWeather_s0000710_en.xml"
  const pattern = new RegExp(
    `href="(\\d{8}T\\d{6}\\.\\d{3}Z_MSC_CitypageWeather_${escapeRegex(siteCode)}_en\\.xml)"`,
    "g",
  );
  const matches: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = pattern.exec(html)) !== null) matches.push(m[1]!);
  if (!matches.length) return null;
  matches.sort();
  return matches[matches.length - 1]!;
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function parseForecast(
  xml: string,
  siteCode: string,
  timezone: string = "UTC",
  now: Date = new Date(),
): SiteForecast {
  const doc = parser.parse(xml);
  const root = doc?.siteData ?? {};
  const fcGroup = root?.forecastGroup?.forecast;
  const list: any[] = Array.isArray(fcGroup) ? fcGroup : fcGroup ? [fcGroup] : [];

  // EC alternates day/night forecasts per calendar date. Collapse into one row per
  // local day, taking the day's high and the night's low.
  const byDate = new Map<string, DailyForecast>();

  for (const fc of list) {
    const period = fc?.period ?? {};
    const periodName: string = String(period?.["@_textForecastName"] ?? "");
    const isNight = /night/i.test(periodName);
    const forecastDate = isoDateFromName(periodName, timezone, now);
    if (!forecastDate) continue;

    const existing = byDate.get(forecastDate) ?? emptyDay(forecastDate);

    // temperatures: <temperatures><temperature class="high"|"low" unitType="metric">N</temperature></temperatures>
    const temps = arrayify(fc?.temperatures?.temperature);
    for (const t of temps) {
      const cls = String(t?.["@_class"] ?? "");
      const value = numOrNull(t?.["#text"] ?? t);
      if (cls === "high") existing.high_temp = value;
      else if (cls === "low") existing.low_temp = value;
    }

    // precipitation accumulation: <precipitation><accumulation><name>Rain|Snow</name><amount unitType="metric">X</amount></accumulation></precipitation>
    const accs = arrayify(fc?.precipitation?.accumulation);
    for (const a of accs) {
      const name = String(a?.name ?? "").toLowerCase();
      const amount = numOrNull(a?.amount?.["#text"] ?? a?.amount);
      if (amount == null) continue;
      if (name.includes("snow")) existing.snow_cm += amount;
      else if (name.includes("rain")) existing.rain_mm += amount;
    }

    // Probability of precipitation per period. EC stores type separately in
    // <precipitation><precipType>...</precipType></precipitation>. When the
    // type field is blank, fall back to temperature-based classification.
    const pop = numOrNull(fc?.abbreviatedForecast?.pop?.["#text"] ?? fc?.abbreviatedForecast?.pop);
    if (pop != null && pop > 0) {
      const precipTypeRaw = fc?.precipitation?.precipType;
      const precipType = String(
        typeof precipTypeRaw === "object" ? precipTypeRaw?.["#text"] ?? "" : precipTypeRaw ?? "",
      ).toLowerCase();
      const summaryText = String(fc?.textSummary ?? "").toLowerCase();
      const isSnow =
        precipType.includes("snow") ||
        (!precipType && (existing.low_temp != null && existing.low_temp <= 0)) ||
        summaryText.includes("snow") ||
        summaryText.includes("flurr");
      const isRain =
        precipType.includes("rain") ||
        precipType.includes("shower") ||
        precipType.includes("drizzle") ||
        (!precipType && !isSnow);
      if (isSnow) existing.snow_pop = Math.max(existing.snow_pop, pop);
      if (isRain) existing.rain_pop = Math.max(existing.rain_pop, pop);
    }

    // humidex / windChill / humidity — pick the larger value across periods for the day.
    const humidex = numOrNull(fc?.humidex?.calculated?.["#text"] ?? fc?.humidex?.calculated);
    if (humidex != null) existing.humidex = Math.max(existing.humidex ?? -Infinity, humidex);
    const windChill = numOrNull(fc?.windChill?.calculated?.["#text"] ?? fc?.windChill?.calculated);
    if (windChill != null) existing.wind_chill = Math.min(existing.wind_chill ?? Infinity, windChill);
    const humidity = numOrNull(fc?.relativeHumidity?.["#text"] ?? fc?.relativeHumidity);
    if (humidity != null) existing.humidity_pct = Math.round(humidity);

    // winds: <winds><wind index="1|2" rank="major">...</wind></winds>
    const windEntries = arrayify(fc?.winds?.wind);
    for (const w of windEntries) {
      const speed = numOrNull(w?.speed?.["#text"] ?? w?.speed);
      if (speed == null) continue;
      if (existing.wind_kph == null || speed > existing.wind_kph) {
        existing.wind_kph = Math.round(speed);
        const gust = numOrNull(w?.gust?.["#text"] ?? w?.gust);
        existing.wind_gust_kph = gust != null && gust > 0 ? Math.round(gust) : null;
        const dir = String(w?.direction?.["#text"] ?? w?.direction ?? "").trim();
        existing.wind_dir = dir || null;
      }
    }

    // textSummary often hints at frost ("frost advisory", "patchy frost", "risk of frost")
    const textSummary = String(fc?.textSummary ?? "");
    if (textSummary) existing.text_summary = (existing.text_summary + " " + textSummary).trim();

    if (existing.low_temp != null && existing.low_temp <= 2) {
      existing.frost_predicted = true;
    }
    if (/frost/i.test(textSummary)) existing.frost_predicted = true;

    byDate.set(forecastDate, existing);
  }

  const days = Array.from(byDate.values()).sort((a, b) =>
    a.forecast_date.localeCompare(b.forecast_date),
  );

  const hourlyEntries = arrayify(root?.hourlyForecastGroup?.hourlyForecast);
  const hours: HourlyForecast[] = [];
  for (const h of hourlyEntries) {
    const stamp = String(h?.["@_dateTimeUTC"] ?? "");
    if (!/^\d{12}$/.test(stamp)) continue;
    const valid_at = `${stamp.slice(0, 4)}-${stamp.slice(4, 6)}-${stamp.slice(6, 8)}T${stamp.slice(8, 10)}:${stamp.slice(10, 12)}:00Z`;
    const temp_c = numOrNull(h?.temperature?.["#text"] ?? h?.temperature);
    const lop = numOrNull(h?.lop?.["#text"] ?? h?.lop) ?? 0;
    const condition = String(h?.condition ?? "");
    const humidex = numOrNull(h?.humidex?.["#text"] ?? h?.humidex);
    const wind_chill = numOrNull(h?.windChill?.["#text"] ?? h?.windChill);
    const speed = numOrNull(h?.wind?.speed?.["#text"] ?? h?.wind?.speed);
    const gust = numOrNull(h?.wind?.gust?.["#text"] ?? h?.wind?.gust);
    const direction = String(h?.wind?.direction?.["#text"] ?? h?.wind?.direction ?? "").trim();
    hours.push({
      valid_at,
      temp_c,
      lop_pct: Math.max(0, Math.min(100, Math.round(lop))),
      condition,
      humidex,
      wind_chill,
      wind_kph: speed != null ? Math.round(speed) : null,
      wind_gust_kph: gust != null && gust > 0 ? Math.round(gust) : null,
      wind_dir: direction || null,
    });
  }
  hours.sort((a, b) => a.valid_at.localeCompare(b.valid_at));

  return {
    site_code: siteCode,
    fetched_at: new Date().toISOString(),
    days,
    hours,
  };
}

function emptyDay(forecast_date: string): DailyForecast {
  return {
    forecast_date,
    high_temp: null,
    low_temp: null,
    rain_mm: 0,
    snow_cm: 0,
    rain_pop: 0,
    snow_pop: 0,
    frost_predicted: false,
    humidex: null,
    wind_chill: null,
    humidity_pct: null,
    wind_kph: null,
    wind_gust_kph: null,
    wind_dir: null,
    text_summary: "",
  };
}

function arrayify<T>(v: T | T[] | undefined | null): T[] {
  if (v == null) return [];
  return Array.isArray(v) ? v : [v];
}

function numOrNull(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

// EC period names ("Today", "Tonight", "Monday", "Monday night", ...) are
// labeled in the city's *local* time. Project them onto the next 7 local days
// using the location's timezone, not UTC, so the date doesn't shift around
// midnight UTC for North American zones.
function isoDateFromName(periodName: string, timezone: string, now: Date): string | null {
  if (!periodName) return null;
  const cleaned = periodName.replace(/\s+night$/i, "").trim().toLowerCase();
  const dayMap: Record<string, number> = {
    sunday: 0, monday: 1, tuesday: 2, wednesday: 3,
    thursday: 4, friday: 5, saturday: 6,
  };
  if (cleaned === "today" || cleaned === "tonight" || cleaned === "this afternoon") {
    return addLocalDays(now, timezone, 0);
  }
  const target = dayMap[cleaned];
  if (target == null) return null;
  const { localWeekday } = localParts(now, timezone);
  // "diff || 7" means same-day-name resolves to next week (today is labelled
  // "Today"/"Tonight" by EC, never by weekday name).
  const diff = (target - localWeekday + 7) % 7 || 7;
  return addLocalDays(now, timezone, diff);
}
