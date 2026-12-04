import { describe, expect, it } from "vitest";
import { buildDateModel, clampDataRange } from "./dateModel";
import { formatDate, formatDateTime } from "./formatDate";
import type { RegulationInfo } from "./types";

function info(over: Partial<RegulationInfo> = {}): RegulationInfo {
  return {
    id: "regulation-m-c",
    label: "Regulation M-C",
    code: "M-C",
    start_at: "2026-09-09T02:00:00Z",
    end_at: "2026-12-02T01:59:00Z",
    status: "active",
    origin: "official",
    confidence: "high",
    seasons: [
      {
        name: "M-8",
        start_at: "2026-11-04T02:00:00Z",
        end_at: "2026-12-02T01:59:00Z",
        active: true,
      },
    ],
    active_season: null,
    eligible_count: 262,
    new_species: [],
    new_megas: [],
    new_items: [],
    new_moves: [],
    sources: [],
    warnings: [],
    roster_status: "official",
    ...over,
  };
}

const NOW = new Date("2026-11-24T12:00:00Z");

describe("clampDataRange", () => {
  it("returns null when there is no data", () => {
    expect(clampDataRange(null, null, NOW)).toBeNull();
    expect(clampDataRange(undefined, undefined, NOW)).toBeNull();
    expect(clampDataRange("", "", NOW)).toBeNull();
  });

  it("clamps a future end to today UTC (season ends in the future)", () => {
    expect(clampDataRange("2026-11-04", "2026-12-01", NOW)).toEqual({
      from: "2026-11-04",
      to: "2026-11-24",
    });
  });

  it("returns null when every day is still in the future", () => {
    expect(clampDataRange("2026-12-01", "2026-12-20", NOW)).toBeNull();
  });

  it("keeps a real past range untouched", () => {
    expect(clampDataRange("2026-11-04", "2026-11-20", NOW)).toEqual({
      from: "2026-11-04",
      to: "2026-11-20",
    });
  });

  it("never returns an inverted range", () => {
    expect(clampDataRange("2026-11-20", "2026-11-10", NOW)).toEqual({
      from: "2026-11-10",
      to: "2026-11-10",
    });
  });

  it("rejects malformed days instead of guessing", () => {
    expect(clampDataRange("not-a-date", "2026-11-10", NOW)).toEqual({
      from: "2026-11-10",
      to: "2026-11-10",
    });
    expect(clampDataRange("garbage", null, NOW)).toBeNull();
  });
});

describe("buildDateModel", () => {
  it("keeps the raw official instants for regulation and season", () => {
    const model = buildDateModel({
      info: info(),
      dataRange: { from: "2026-11-04", to: "2026-11-20" },
      now: NOW,
      timeZone: "UTC",
      locale: "es-ES",
    });
    expect(model.regulation.from).toBe("2026-09-09T02:00:00Z");
    expect(model.regulation.to).toBe("2026-12-02T01:59:00Z");
    expect(model.season?.from).toBe("2026-11-04T02:00:00Z");
    expect(model.season?.to).toBe("2026-12-02T01:59:00Z");
  });

  it("clamps data to today when the season ends in the future", () => {
    const model = buildDateModel({
      info: info(),
      dataRange: { from: "2026-11-04", to: "2026-12-01" },
      now: NOW,
      timeZone: "UTC",
      locale: "es-ES",
    });
    expect(model.data).toEqual({
      from: "2026-11-04",
      to: "2026-11-24",
      fromLabel: formatDate("2026-11-04", "es-ES"),
      toLabel: formatDate("2026-11-24", "es-ES"),
    });
  });

  it("reports null data when the snapshot has no real dates", () => {
    const model = buildDateModel({
      info: info(),
      dataRange: null,
      now: NOW,
      timeZone: "UTC",
    });
    expect(model.data).toBeNull();
  });

  it("renders the midnight crossing in a fixed timezone", () => {
    // 2026-11-04T02:00Z is 2026-11-03 23:00 in Chile (UTC-3 in November).
    const model = buildDateModel({
      info: info(),
      dataRange: null,
      now: NOW,
      timeZone: "America/Santiago",
      locale: "es-ES",
    });
    expect(model.season?.fromLabel).toContain("23:00");
    expect(model.season?.fromLabel).toMatch(/\b3\b/);
    expect(model.season?.fromLabel).not.toMatch(/\b4\b/);
  });

  it("uses no explicit zone when timeZone is system", () => {
    const model = buildDateModel({
      info: info(),
      dataRange: null,
      now: NOW,
      timeZone: "system",
      locale: "es-ES",
    });
    expect(model.regulation.fromLabel).toBe(
      formatDateTime("2026-09-09T02:00:00Z", "es-ES", "system"),
    );
  });

  it("never shifts UTC data days with the display timezone", () => {
    const shifted = buildDateModel({
      info: info(),
      dataRange: { from: "2026-11-04", to: "2026-11-20" },
      now: NOW,
      timeZone: "Pacific/Kiritimati",
      locale: "es-ES",
    });
    expect(shifted.data?.fromLabel).toBe(formatDate("2026-11-04", "es-ES"));
    expect(shifted.data?.toLabel).toBe(formatDate("2026-11-20", "es-ES"));
  });

  it("has no season row when the regulation publishes none", () => {
    const model = buildDateModel({
      info: info({ seasons: [], active_season: null }),
      dataRange: null,
      now: NOW,
      timeZone: "UTC",
    });
    expect(model.season).toBeNull();
  });
});
