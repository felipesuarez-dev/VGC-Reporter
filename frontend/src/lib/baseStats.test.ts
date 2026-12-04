import { describe, expect, it } from "vitest";
import { highlightStats } from "./baseStats";

describe("highlightStats", () => {
  it("picks the two highest and the two lowest", () => {
    expect(
      highlightStats({ hp: 60, atk: 120, def: 70, spa: 130, spd: 80, spe: 140 }),
    ).toEqual({ high: ["spe", "spa"], low: ["hp", "def"] });
  });

  it("breaks ties by the canonical order", () => {
    expect(
      highlightStats({ hp: 100, atk: 100, def: 90, spa: 90, spd: 50, spe: 50 }),
    ).toEqual({ high: ["hp", "atk"], low: ["spd", "spe"] });
  });

  it("returns nothing with fewer than four stats", () => {
    expect(highlightStats({ hp: 60, atk: 120, def: 70 })).toEqual({
      high: [],
      low: [],
    });
  });

  it("returns nothing when every value is equal", () => {
    expect(
      highlightStats({
        hp: 100,
        atk: 100,
        def: 100,
        spa: 100,
        spd: 100,
        spe: 100,
      }),
    ).toEqual({ high: [], low: [] });
  });

  it("never puts a stat in both groups", () => {
    const highlight = highlightStats({
      hp: 1,
      atk: 2,
      def: 3,
      spa: 4,
      spd: 5,
      spe: 6,
    });
    expect(highlight.high.filter((key) => highlight.low.includes(key))).toEqual(
      [],
    );
    expect(highlight.high).toEqual(["spe", "spd"]);
    expect(highlight.low).toEqual(["hp", "atk"]);
  });
});
