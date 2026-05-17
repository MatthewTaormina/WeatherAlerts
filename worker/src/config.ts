export const THRESHOLDS = {
  tempC: 3,
  rainMm: 5,
  snowCm: 2,
} as const;

export const SUMMARY_INTERVAL_MS = 24 * 60 * 60 * 1000;

export type EventType = "frost" | "rain" | "snow";

export interface Env {
  DB: D1Database;
  ARCHIVE?: R2Bucket;
  NTFY_BASE_URL: string;
  EC_DATAMART_BASE: string;
  SNAPSHOT_RETENTION_DAYS: string;
  ADMIN_TOKEN?: string;
}
