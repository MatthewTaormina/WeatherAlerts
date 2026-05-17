import type { LocationRow } from "./db.js";
import type { SnapshotRow } from "./deltas.js";

export function buildSummaryMarkdown(
  location: LocationRow,
  snapshotsByDate: Map<string, SnapshotRow>,
  now: Date,
): string {
  const today = now.toISOString().slice(0, 10);
  const dates = Array.from(snapshotsByDate.keys()).sort();
  const lines: string[] = [];
  lines.push(`# ${location.name} — daily summary`);
  lines.push(`Generated: ${now.toISOString()}`);
  lines.push("");
  lines.push("| Date | High °C | Low °C | Rain mm | Snow cm | Frost |");
  lines.push("|---|---:|---:|---:|---:|:---:|");
  for (const d of dates) {
    const s = snapshotsByDate.get(d)!;
    lines.push(
      `| ${d}${d === today ? " (today)" : ""} | ${fmt(s.high_temp)} | ${fmt(s.low_temp)} | ${fmt(s.rain_mm)} | ${fmt(s.snow_cm)} | ${s.frost_predicted ? "yes" : "—"} |`,
    );
  }
  return lines.join("\n") + "\n";
}

function fmt(n: number | null | undefined): string {
  if (n == null) return "—";
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

export function r2Key(slug: string, now: Date): string {
  return `${slug}/${now.toISOString().slice(0, 10)}.md`;
}
