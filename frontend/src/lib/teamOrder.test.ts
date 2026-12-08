import { describe, expect, it } from "vitest";
import { sortFavoritesFirst } from "./teamOrder";

describe("sortFavoritesFirst", () => {
  it("puts favorites on top and keeps the newest first within each group", () => {
    const teams = [
      { name: "a", favorite: false, updated_at: "2026-12-08T10:00:00Z" },
      { name: "b", favorite: true, updated_at: "2026-12-01T10:00:00Z" },
      { name: "c", favorite: false, updated_at: "2026-12-09T10:00:00Z" },
      { name: "d", favorite: true, updated_at: "2026-12-05T10:00:00Z" },
    ];
    expect(sortFavoritesFirst(teams).map((team) => team.name)).toEqual(["d", "b", "c", "a"]);
  });
});
