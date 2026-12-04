import { describe, expect, it } from "vitest";
import { parseCoachUsage } from "./coachUsage";

describe("parseCoachUsage", () => {
  it("turns the compact backend string into three periods", () => {
    const periods = parseCoachUsage(
      'rolling: {"used":12,"limit":100} · weekly: 34% · monthly: 7.5%',
    );
    expect(periods.map((period) => period.key)).toEqual([
      "rolling",
      "weekly",
      "monthly",
    ]);
    expect(periods[0].percent).toBe(12);
    expect(periods[0].detail).toBe("12 / 100");
    expect(periods[1].percent).toBe(34);
    expect(periods[2].percent).toBe(7.5);
  });

  it("parses the nested usage object returned by the new endpoint", () => {
    const periods = parseCoachUsage(
      JSON.stringify({
        usage: {
          monthly: {
            percent: 63,
            resetsAt: "2026-12-03T21:28:29.000Z",
            status: "ok",
          },
          rolling: { percent: 7, status: "ok" },
          weekly: { percent: 66, status: "ok" },
        },
      }),
    );
    expect(periods.map((period) => period.percent)).toEqual([7, 66, 63]);
    expect(periods[2].resetAt).toBe("2026-12-03T21:28:29.000Z");
    expect(periods[2].detail).toBe("63%");
  });

  it("keeps reset dates in the detail", () => {
    const periods = parseCoachUsage(
      'rolling: {"used":9,"limit":10,"resets_at":"2026-11-30T00:00:00Z"}',
    );
    expect(periods[0].resetAt).toBe("2026-11-30T00:00:00Z");
  });

  it("falls back to the raw text when the payload is unknown", () => {
    const periods = parseCoachUsage("opaque payload");
    expect(periods).toHaveLength(1);
    expect(periods[0].percent).toBeNull();
    expect(periods[0].detail).toBe("opaque payload");
  });

  it("returns nothing for an empty payload", () => {
    expect(parseCoachUsage(null)).toEqual([]);
    expect(parseCoachUsage("")).toEqual([]);
  });
});
