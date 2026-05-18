import type { Period } from "./topics.js";
import { localParts } from "./time.js";

const DAILY_PUSH_HOUR = 7; // 7am local for daily-and-longer interval pushes

// True when the given interval-<period> bucket should fire in this cron tick.
// All decisions are anchored on the location's local wall clock.
export function shouldFireInterval(period: Period, now: Date, timezone: string): boolean {
  const { localHour, localWeekday, localDate } = localParts(now, timezone);
  switch (period) {
    case "1hr":  return true;                       // every tick
    case "3hr":  return localHour % 3 === 0;        // 0,3,6,9,12,15,18,21
    case "6hr":  return localHour % 6 === 1;        // 1,7,13,19
    case "12hr": return localHour === 7 || localHour === 19;
    case "1d":   return localHour === DAILY_PUSH_HOUR;
    case "3d": {
      if (localHour !== DAILY_PUSH_HOUR) return false;
      // Day-of-epoch parity so all locations on the same date fire together.
      const [y, m, d] = localDate.split("-").map(Number);
      const dayOfEpoch = Math.floor(Date.UTC(y!, m! - 1, d!) / 86400000);
      return dayOfEpoch % 3 === 0;
    }
    case "7d":
      // Monday at 7am local.
      return localHour === DAILY_PUSH_HOUR && localWeekday === 1;
  }
}
