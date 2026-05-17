import { XMLParser } from "fast-xml-parser";

export interface DailyForecast {
  forecast_date: string; // YYYY-MM-DD (local Canada day)
  high_temp: number | null;
  low_temp: number | null;
  rain_mm: number;
  snow_cm: number;
  frost_predicted: boolean;
  text_summary: string;
}

export interface SiteForecast {
  site_code: string;
  fetched_at: string;
  days: DailyForecast[];
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  parseAttributeValue: true,
  parseTagValue: true,
});

export function buildFeedUrl(base: string, province: string, siteCode: string): string {
  // e.g. https://dd.weather.gc.ca/citypage_weather/xml/ON/s0000458_e.xml
  // EC datamart uses 's0000xxx' style ids; the user-facing 'on-118' maps via the
  // siteList file. For now we accept whatever id format the caller stores and
  // assume it's the datamart filename (e.g. 's0000458') OR the city code variant.
  return `${base}/${province.toUpperCase()}/${siteCode}_e.xml`;
}

export async function fetchForecast(
  base: string,
  province: string,
  siteCode: string,
  fetchImpl: typeof fetch = fetch,
): Promise<SiteForecast> {
  const url = buildFeedUrl(base, province, siteCode);
  const res = await fetchImpl(url, { headers: { "user-agent": "WeatherAlerts/0.1" } });
  if (!res.ok) throw new Error(`EC fetch ${url} -> ${res.status}`);
  const xml = await res.text();
  return parseForecast(xml, siteCode);
}

export function parseForecast(xml: string, siteCode: string): SiteForecast {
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
    const forecastDate = isoDateFromName(periodName);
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

  return {
    site_code: siteCode,
    fetched_at: new Date().toISOString(),
    days,
  };
}

function emptyDay(forecast_date: string): DailyForecast {
  return {
    forecast_date,
    high_temp: null,
    low_temp: null,
    rain_mm: 0,
    snow_cm: 0,
    frost_predicted: false,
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

// EC period names look like "Tuesday", "Tuesday night", "Wednesday", ...
// We project them onto the next 7 calendar days starting today (UTC; EC uses local
// but the day labels are stable across one day's worth of advancing).
function isoDateFromName(periodName: string): string | null {
  if (!periodName) return null;
  const cleaned = periodName.replace(/\s+night$/i, "").trim().toLowerCase();
  const dayMap: Record<string, number> = {
    sunday: 0, monday: 1, tuesday: 2, wednesday: 3,
    thursday: 4, friday: 5, saturday: 6,
  };
  if (cleaned === "today" || cleaned === "tonight" || cleaned === "this afternoon") {
    return toIsoDate(new Date());
  }
  const target = dayMap[cleaned];
  if (target == null) return null;
  const now = new Date();
  const diff = (target - now.getUTCDay() + 7) % 7 || 7;
  // "diff || 7" means same-day-name resolves to next week, which matches the
  // 7-day forecast horizon (today is named "Today/Tonight" not its weekday).
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + diff));
  return toIsoDate(d);
}

function toIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}
