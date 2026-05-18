export interface Env {
  DB: D1Database;
  ARCHIVE?: R2Bucket;
  NTFY_BASE_URL: string;
  EC_DATAMART_BASE: string;
  SNAPSHOT_RETENTION_DAYS: string;
  TOPIC_PREFIX?: string;
  ADMIN_TOKEN?: string;
  PUBLIC_BASE_URL?: string;
}
