import { describe, it, expect } from "vitest";
import { parseForecast } from "../src/ec.js";

const SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<siteData>
  <forecastGroup>
    <forecast>
      <period textForecastName="Today">Today</period>
      <textSummary>Sunny. High 14.</textSummary>
      <temperatures>
        <temperature class="high" unitType="metric">14</temperature>
      </temperatures>
      <precipitation>
        <accumulation>
          <name>Rain</name>
          <amount unitType="metric">2</amount>
        </accumulation>
      </precipitation>
    </forecast>
    <forecast>
      <period textForecastName="Tonight">Tonight</period>
      <textSummary>Patchy frost. Low 1.</textSummary>
      <temperatures>
        <temperature class="low" unitType="metric">1</temperature>
      </temperatures>
    </forecast>
  </forecastGroup>
</siteData>`;

describe("parseForecast", () => {
  it("collapses day+night into one row, captures temps, rain, and frost", () => {
    const res = parseForecast(SAMPLE, "on-118");
    expect(res.site_code).toBe("on-118");
    expect(res.days).toHaveLength(1);
    const d = res.days[0]!;
    expect(d.high_temp).toBe(14);
    expect(d.low_temp).toBe(1);
    expect(d.rain_mm).toBe(2);
    expect(d.frost_predicted).toBe(true); // low <= 2 AND text mentions frost
  });
});
