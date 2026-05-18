import { describe, it, expect } from "vitest";
import { shouldFireInterval } from "../src/schedule.js";
import type { Period } from "../src/topics.js";

// Build a Date such that the given timezone reads exactly localHour:00 on
// some arbitrary date. America/Toronto on 2026-05-18 is EDT (UTC-4) so
// localHour + 4 = UTC hour (rolling into 2026-05-19 once it overflows).
function atToronto(localHour: number): Date {
  return new Date(Date.UTC(2026, 4, 18, localHour + 4, 0, 0));
}

describe("shouldFireInterval (America/Toronto, 2026-05-18 Mon)", () => {
  const tz = "America/Toronto";

  it("1hr fires every hour", () => {
    for (let h = 0; h < 24; h++) {
      expect(shouldFireInterval("1hr", atToronto(h), tz)).toBe(true);
    }
  });

  it("3hr fires at 0, 3, 6, 9, 12, 15, 18, 21", () => {
    const expected = new Set([0, 3, 6, 9, 12, 15, 18, 21]);
    for (let h = 0; h < 24; h++) {
      expect(shouldFireInterval("3hr", atToronto(h), tz)).toBe(expected.has(h));
    }
  });

  it("6hr fires at 1, 7, 13, 19", () => {
    const expected = new Set([1, 7, 13, 19]);
    for (let h = 0; h < 24; h++) {
      expect(shouldFireInterval("6hr", atToronto(h), tz)).toBe(expected.has(h));
    }
  });

  it("12hr fires at 7 and 19", () => {
    const expected = new Set([7, 19]);
    for (let h = 0; h < 24; h++) {
      expect(shouldFireInterval("12hr", atToronto(h), tz)).toBe(expected.has(h));
    }
  });

  it("1d fires only at 7", () => {
    for (let h = 0; h < 24; h++) {
      expect(shouldFireInterval("1d", atToronto(h), tz)).toBe(h === 7);
    }
  });

  it("7d fires only at Monday 7am local", () => {
    // 2026-05-18 is a Monday; at 7am EDT it should fire.
    expect(shouldFireInterval("7d", atToronto(7), tz)).toBe(true);
    expect(shouldFireInterval("7d", atToronto(8), tz)).toBe(false);
    // 2026-05-19 is Tuesday — should not fire.
    expect(shouldFireInterval("7d", new Date("2026-05-19T11:00:00Z"), tz)).toBe(false);
  });

  it("respects timezone: a UTC instant that's 3am Toronto is 8am UTC", () => {
    // 7am EDT = 11:00 UTC. Verify the schedule uses local, not UTC.
    const at7amEDT = new Date("2026-05-18T11:00:00Z");
    expect(shouldFireInterval("1d", at7amEDT, "America/Toronto")).toBe(true);
    // Same instant under UTC tz reads as 11:00 UTC → 1d shouldn't fire.
    expect(shouldFireInterval("1d", at7amEDT, "UTC")).toBe(false);
  });

  for (const p of ["1hr", "3hr", "6hr", "12hr", "1d", "7d"] as Period[]) {
    it(`shouldFireInterval is total for ${p}`, () => {
      // Smoke test — never throws.
      for (let h = 0; h < 24; h++) shouldFireInterval(p, atToronto(h), tz);
    });
  }
});
