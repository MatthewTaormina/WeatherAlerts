export const PERIODS = ["1hr", "3hr", "6hr", "12hr", "1d", "3d", "7d"] as const;
export type Period = (typeof PERIODS)[number];

export const MODES = ["interval", "next"] as const;
export type Mode = (typeof MODES)[number];

export type TopicKey = `${Mode}-${Period}`;

export function topicKey(mode: Mode, period: Period): TopicKey {
  return `${mode}-${period}`;
}

export function topicName(prefix: string, locationId: string, mode: Mode, period: Period): string {
  const parts = [prefix, locationId, mode, period].filter(Boolean);
  return parts.join("-");
}

// Duration in milliseconds for a given period (used for next-N half-span heartbeat).
export function periodMs(period: Period): number {
  switch (period) {
    case "1hr":  return 60 * 60 * 1000;
    case "3hr":  return 3  * 60 * 60 * 1000;
    case "6hr":  return 6  * 60 * 60 * 1000;
    case "12hr": return 12 * 60 * 60 * 1000;
    case "1d":   return 24 * 60 * 60 * 1000;
    case "3d":   return 3  * 24 * 60 * 60 * 1000;
    case "7d":   return 7  * 24 * 60 * 60 * 1000;
  }
}

export function halfSpanMs(period: Period): number {
  return periodMs(period) / 2;
}
