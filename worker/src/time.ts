// Wall-clock components of `at` in the given IANA timezone.
export function localParts(
  at: Date,
  timezone: string,
): { localHour: number; localDate: string; localWeekday: number } {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    weekday: "short",
    hour12: false,
  });
  const parts = Object.fromEntries(fmt.formatToParts(at).map((p) => [p.type, p.value]));
  const weekdayMap: Record<string, number> = {
    Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
  };
  return {
    localHour: Number(parts.hour),
    localDate: `${parts.year}-${parts.month}-${parts.day}`,
    localWeekday: weekdayMap[parts.weekday!] ?? 0,
  };
}

// Returns YYYY-MM-DD `offsetDays` after the local-today in `timezone`.
export function addLocalDays(at: Date, timezone: string, offsetDays: number): string {
  const { localDate } = localParts(at, timezone);
  const [y, m, d] = localDate.split("-").map(Number);
  const utcAnchor = Date.UTC(y!, m! - 1, d! + offsetDays);
  return new Date(utcAnchor).toISOString().slice(0, 10);
}
