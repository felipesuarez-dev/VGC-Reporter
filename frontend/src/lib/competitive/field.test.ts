import { describe, expect, it } from "vitest";
import {
  collectSetters,
  DEFAULT_FIELD,
  mergeSetters,
  sanitizeField,
  sameField,
} from "./field";
import { emptyTeamMember, type TeamMember } from "../types";

function member(species: string, over: Partial<TeamMember> = {}): TeamMember {
  return { ...emptyTeamMember(species), ...over };
}

describe("collectSetters", () => {
  it("detects moves, weather abilities, terrain and Unburden", () => {
    const setters = collectSetters([
      member("Whimsicott", { moves: ["Tailwind", "Moonblast", "Protect", "Encore"] }),
      member("Farigiraf", { moves: ["Trick Room", "Hyper Voice", "Protect", "Foul Play"] }),
      member("Torkoal", { ability: "Drought" }),
      member("Rillaboom", { ability: "Grassy Surge" }),
      member("Sneasler", { ability: "Unburden" }),
    ]);
    expect(setters.tailwind).toEqual(["Whimsicott"]);
    expect(setters.trickRoom).toEqual(["Farigiraf"]);
    expect(setters.weather.Sun).toEqual(["Torkoal"]);
    expect(setters.terrain.Grassy).toEqual(["Rillaboom"]);
    expect(setters.unburden).toEqual(["Sneasler"]);
  });

  it("recognizes moves with alternative slashes and ignores empty slots", () => {
    const setters = collectSetters([
      member("Pelipper", { moves: ["Tailwind / Protect", "", "Hurricane", "Wide Guard"] }),
      member(""),
    ]);
    expect(setters.tailwind).toEqual(["Pelipper"]);
  });
});

describe("sanitizeField", () => {
  const noSetters = mergeSetters(
    collectSetters([member("Incineroar")]),
    collectSetters([member("Rillaboom")]),
  );

  it("clears every option neither team can create", () => {
    const { field, cleared } = sanitizeField(
      {
        ...DEFAULT_FIELD,
        weather: "Sun",
        terrain: "Grassy",
        trickRoom: true,
        tailwindMine: true,
        tailwindRival: true,
        unburdenMine: true,
      },
      noSetters,
    );
    expect(field.weather).toBeNull();
    expect(field.terrain).toBeNull();
    expect(field.trickRoom).toBe(false);
    expect(field.tailwindMine).toBe(false);
    expect(field.tailwindRival).toBe(false);
    expect(field.unburdenMine).toBe(false);
    expect(cleared).toEqual([
      "weather",
      "terrain",
      "trick-room",
      "tailwind-mine",
      "tailwind-rival",
      "unburden-mine",
    ]);
  });

  it("keeps a valid Tailwind and forces the owner when only one side sets it", () => {
    const setters = mergeSetters(
      collectSetters([member("Whimsicott", { moves: ["Tailwind"] })]),
      collectSetters([member("Tornadus", { moves: ["Tailwind"] })]),
    );
    const { field, cleared } = sanitizeField(
      { ...DEFAULT_FIELD, tailwindMine: true },
      setters,
    );
    expect(field.tailwindMine).toBe(true);
    expect(field.tailwindRival).toBe(false);
    expect(cleared).toEqual([]);

    const onlyRival = mergeSetters(
      collectSetters([member("Incineroar")]),
      collectSetters([member("Tornadus", { moves: ["Tailwind"] })]),
    );
    const forced = sanitizeField(
      { ...DEFAULT_FIELD, tailwindMine: true },
      onlyRival,
    );
    expect(forced.field.tailwindMine).toBe(false);
    expect(forced.cleared).toContain("tailwind-mine");
  });

  it("forces the owner of a weather only one team can set", () => {
    const setters = mergeSetters(
      collectSetters([member("Incineroar")]),
      collectSetters([member("Torkoal", { ability: "Drought" })]),
    );
    const { field } = sanitizeField(
      { ...DEFAULT_FIELD, weather: "Sun", weatherOwner: "mine" },
      setters,
    );
    expect(field.weather).toBe("Sun");
    expect(field.weatherOwner).toBe("rival");
  });

  it("keeps the selected owner when both teams can set the same weather", () => {
    const setters = mergeSetters(
      collectSetters([member("Torkoal", { ability: "Drought" })]),
      collectSetters([member("Charizard", { ability: "Drought" })]),
    );
    const { field } = sanitizeField(
      { ...DEFAULT_FIELD, weather: "Sun", weatherOwner: "rival" },
      setters,
    );
    expect(field.weatherOwner).toBe("rival");
  });

  it("treats an untouched field as stable", () => {
    expect(sameField(DEFAULT_FIELD, { ...DEFAULT_FIELD })).toBe(true);
  });

  it("validates screens, ally effects and global auras", () => {
    const setters = mergeSetters(
      collectSetters([
        member("Grimmsnarl", {
          moves: ["Reflect", "Light Screen", "Aurora Veil", "Helping Hand"],
        }),
        member("Torkoal", { ability: "Drought" }),
      ]),
      collectSetters([
        member("Incineroar", { ability: "Friend Guard" }),
        member("Ting-Lu", { ability: "Vessel of Ruin" }),
      ]),
    );
    const { field, cleared } = sanitizeField(
      {
        ...DEFAULT_FIELD,
        reflectMine: true,
        lightScreenMine: true,
        auroraVeilMine: true,
        helpingHandMine: true,
        friendGuardRival: true,
        vesselOfRuin: true,
        fairyAura: true,
      },
      setters,
    );
    expect(field.reflectMine).toBe(true);
    expect(field.lightScreenMine).toBe(true);
    expect(field.helpingHandMine).toBe(true);
    expect(field.friendGuardRival).toBe(true);
    expect(field.vesselOfRuin).toBe(true);
    // Aurora Veil needs snow; Fairy Aura has no setter on either team.
    expect(field.auroraVeilMine).toBe(false);
    expect(field.fairyAura).toBe(false);
    expect(cleared).toContain("aurora-veil-mine");
    expect(cleared).toContain("fairy-aura");
  });

  it("allows Aurora Veil only while snow is on the field", () => {
    const setters = mergeSetters(
      collectSetters([
        member("Ninetales-Alola", { ability: "Snow Warning" }),
        member("Grimmsnarl", { moves: ["Aurora Veil"] }),
      ]),
      collectSetters([member("Incineroar")]),
    );
    const snow = sanitizeField(
      { ...DEFAULT_FIELD, weather: "Snow", auroraVeilMine: true },
      setters,
    );
    expect(snow.field.auroraVeilMine).toBe(true);
    expect(snow.cleared).toEqual([]);

    const sun = sanitizeField(
      { ...DEFAULT_FIELD, weather: "Sun", auroraVeilMine: true },
      setters,
    );
    expect(sun.field.weather).toBeNull();
    expect(sun.field.auroraVeilMine).toBe(false);
    expect(sun.cleared).toContain("weather");
    expect(sun.cleared).toContain("aurora-veil-mine");
  });
});
