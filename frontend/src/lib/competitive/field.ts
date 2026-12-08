import { canonicalSpeciesId, type TeamMember } from "../types";

export type LabWeather = "Sun" | "Rain" | "Sand" | "Snow";
export type LabTerrain = "Electric" | "Grassy" | "Psychic" | "Misty";
export type FieldOwner = "mine" | "rival";
export type DamageMode = "max" | "average";

export const WEATHERS: readonly LabWeather[] = ["Sun", "Rain", "Sand", "Snow"];
export const TERRAINS: readonly LabTerrain[] = [
  "Electric",
  "Grassy",
  "Psychic",
  "Misty",
];

export interface SideSetters {
  tailwind: string[];
  trickRoom: string[];
  unburden: string[];
  reflect: string[];
  lightScreen: string[];
  auroraVeil: string[];
  helpingHand: string[];
  friendGuard: string[];
  intimidate: string[];
  gravity: string[];
  fairyAura: string[];
  darkAura: string[];
  auraBreak: string[];
  beadsOfRuin: string[];
  swordOfRuin: string[];
  tabletsOfRuin: string[];
  vesselOfRuin: string[];
  weather: Record<LabWeather, string[]>;
  terrain: Record<LabTerrain, string[]>;
}

export interface FieldSetters {
  mine: SideSetters;
  rival: SideSetters;
}

export interface LabFieldState {
  weather: LabWeather | null;
  weatherOwner: FieldOwner;
  terrain: LabTerrain | null;
  terrainOwner: FieldOwner;
  trickRoom: boolean;
  trickRoomOwner: FieldOwner;
  tailwindMine: boolean;
  tailwindRival: boolean;
  unburdenMine: boolean;
  unburdenRival: boolean;
  reflectMine: boolean;
  reflectRival: boolean;
  lightScreenMine: boolean;
  lightScreenRival: boolean;
  auroraVeilMine: boolean;
  auroraVeilRival: boolean;
  helpingHandMine: boolean;
  helpingHandRival: boolean;
  friendGuardMine: boolean;
  friendGuardRival: boolean;
  intimidateMine: boolean;
  intimidateRival: boolean;
  gravity: boolean;
  fairyAura: boolean;
  darkAura: boolean;
  auraBreak: boolean;
  beadsOfRuin: boolean;
  swordOfRuin: boolean;
  tabletsOfRuin: boolean;
  vesselOfRuin: boolean;
  damageMode: DamageMode;
  crit: boolean;
}

export type FieldEffect =
  | "weather"
  | "terrain"
  | "trick-room"
  | "tailwind-mine"
  | "tailwind-rival"
  | "unburden-mine"
  | "unburden-rival"
  | "reflect-mine"
  | "reflect-rival"
  | "light-screen-mine"
  | "light-screen-rival"
  | "aurora-veil-mine"
  | "aurora-veil-rival"
  | "helping-hand-mine"
  | "helping-hand-rival"
  | "friend-guard-mine"
  | "friend-guard-rival"
  | "intimidate-mine"
  | "intimidate-rival"
  | "gravity"
  | "fairy-aura"
  | "dark-aura"
  | "aura-break"
  | "beads-of-ruin"
  | "sword-of-ruin"
  | "tablets-of-ruin"
  | "vessel-of-ruin";

export const DEFAULT_FIELD: LabFieldState = {
  weather: null,
  weatherOwner: "mine",
  terrain: null,
  terrainOwner: "mine",
  trickRoom: false,
  trickRoomOwner: "mine",
  tailwindMine: false,
  tailwindRival: false,
  unburdenMine: false,
  unburdenRival: false,
  reflectMine: false,
  reflectRival: false,
  lightScreenMine: false,
  lightScreenRival: false,
  auroraVeilMine: false,
  auroraVeilRival: false,
  helpingHandMine: false,
  helpingHandRival: false,
  friendGuardMine: false,
  friendGuardRival: false,
  intimidateMine: false,
  intimidateRival: false,
  gravity: false,
  fairyAura: false,
  darkAura: false,
  auraBreak: false,
  beadsOfRuin: false,
  swordOfRuin: false,
  tabletsOfRuin: false,
  vesselOfRuin: false,
  damageMode: "max",
  crit: false,
};

const WEATHER_ABILITIES: Record<LabWeather, string[]> = {
  Sun: ["Drought", "Orichalcum Pulse"],
  Rain: ["Drizzle", "Primordial Sea"],
  Sand: ["Sand Stream", "Sand Spit"],
  Snow: ["Snow Warning"],
};

const WEATHER_MOVES: Record<LabWeather, string[]> = {
  Sun: ["Sunny Day"],
  Rain: ["Rain Dance"],
  Sand: ["Sandstorm"],
  Snow: ["Snowscape", "Chilly Reception"],
};

const TERRAIN_ABILITIES: Record<LabTerrain, string[]> = {
  Electric: ["Electric Surge"],
  Grassy: ["Grassy Surge"],
  Psychic: ["Psychic Surge"],
  Misty: ["Misty Surge"],
};

/**
 * The terrain a Pokémon sets on entry with its ability (Grassy Surge...), or
 * null. Used to judge turn 1: a lead Rillaboom's Grassy Glide has priority
 * even when the Lab field is left without terrain.
 */
export function entryTerrain(ability: string | null | undefined): LabTerrain | null {
  if (!ability) return null;
  const name = ability.trim().toLowerCase();
  for (const terrain of TERRAINS) {
    if (TERRAIN_ABILITIES[terrain].some((entry) => entry.toLowerCase() === name)) return terrain;
  }
  return null;
}

const TERRAIN_MOVES: Record<LabTerrain, string[]> = {
  Electric: ["Electric Terrain"],
  Grassy: ["Grassy Terrain"],
  Psychic: ["Psychic Terrain"],
  Misty: ["Misty Terrain"],
};

function emptySideSetters(): SideSetters {
  return {
    tailwind: [],
    trickRoom: [],
    unburden: [],
    reflect: [],
    lightScreen: [],
    auroraVeil: [],
    helpingHand: [],
    friendGuard: [],
    intimidate: [],
    gravity: [],
    fairyAura: [],
    darkAura: [],
    auraBreak: [],
    beadsOfRuin: [],
    swordOfRuin: [],
    tabletsOfRuin: [],
    vesselOfRuin: [],
    weather: {
      Sun: [],
      Rain: [],
      Sand: [],
      Snow: [],
    },
    terrain: {
      Electric: [],
      Grassy: [],
      Psychic: [],
      Misty: [],
    },
  };
}

function addUnique(list: string[], species: string) {
  if (species && !list.includes(species)) list.push(species);
}

function hasMove(member: TeamMember, name: string): boolean {
  const wanted = canonicalSpeciesId(name);
  return member.moves.some((raw) =>
    raw
      .split("/")
      .some((part) => canonicalSpeciesId(part.trim()) === wanted),
  );
}

function hasAbility(member: TeamMember, name: string): boolean {
  return canonicalSpeciesId(member.ability ?? "") === canonicalSpeciesId(name);
}

/** Creatures on one side that can actually put each field effect in play. */
export function collectSetters(members: TeamMember[]): SideSetters {
  const setters = emptySideSetters();
  for (const member of members) {
    const species = member.species.trim();
    if (!species) continue;
    if (hasMove(member, "Tailwind")) addUnique(setters.tailwind, species);
    if (hasMove(member, "Trick Room")) addUnique(setters.trickRoom, species);
    if (hasAbility(member, "Unburden")) addUnique(setters.unburden, species);
    if (hasMove(member, "Reflect")) addUnique(setters.reflect, species);
    if (hasMove(member, "Light Screen")) addUnique(setters.lightScreen, species);
    if (hasMove(member, "Aurora Veil")) addUnique(setters.auroraVeil, species);
    if (hasMove(member, "Helping Hand")) addUnique(setters.helpingHand, species);
    if (hasAbility(member, "Friend Guard")) addUnique(setters.friendGuard, species);
    if (hasAbility(member, "Intimidate")) addUnique(setters.intimidate, species);
    if (hasMove(member, "Gravity")) addUnique(setters.gravity, species);
    if (hasAbility(member, "Fairy Aura")) addUnique(setters.fairyAura, species);
    if (hasAbility(member, "Dark Aura")) addUnique(setters.darkAura, species);
    if (hasAbility(member, "Aura Break")) addUnique(setters.auraBreak, species);
    if (hasAbility(member, "Beads of Ruin")) addUnique(setters.beadsOfRuin, species);
    if (hasAbility(member, "Sword of Ruin")) addUnique(setters.swordOfRuin, species);
    if (hasAbility(member, "Tablets of Ruin")) addUnique(setters.tabletsOfRuin, species);
    if (hasAbility(member, "Vessel of Ruin")) addUnique(setters.vesselOfRuin, species);

    for (const weather of WEATHERS) {
      const available =
        WEATHER_ABILITIES[weather].some((name) => hasAbility(member, name)) ||
        WEATHER_MOVES[weather].some((name) => hasMove(member, name));
      if (available) addUnique(setters.weather[weather], species);
    }
    for (const terrain of TERRAINS) {
      const available =
        TERRAIN_ABILITIES[terrain].some((name) => hasAbility(member, name)) ||
        TERRAIN_MOVES[terrain].some((name) => hasMove(member, name));
      if (available) addUnique(setters.terrain[terrain], species);
    }
  }
  return setters;
}

export function mergeSetters(
  mine: SideSetters,
  rival: SideSetters,
): FieldSetters {
  return { mine, rival };
}

function sideHasWeather(side: SideSetters, weather: LabWeather): boolean {
  return side.weather[weather].length > 0;
}

function sideHasTerrain(side: SideSetters, terrain: LabTerrain): boolean {
  return side.terrain[terrain].length > 0;
}

function forceOwner(
  current: FieldOwner,
  mine: boolean,
  rival: boolean,
): FieldOwner {
  if (mine && !rival) return "mine";
  if (rival && !mine) return "rival";
  return current;
}

type GlobalSetterKey =
  | "gravity"
  | "fairyAura"
  | "darkAura"
  | "auraBreak"
  | "beadsOfRuin"
  | "swordOfRuin"
  | "tabletsOfRuin"
  | "vesselOfRuin";

type GlobalFieldKey =
  | "gravity"
  | "fairyAura"
  | "darkAura"
  | "auraBreak"
  | "beadsOfRuin"
  | "swordOfRuin"
  | "tabletsOfRuin"
  | "vesselOfRuin";

function hasGlobal(setters: FieldSetters, key: GlobalSetterKey): boolean {
  return setters.mine[key].length > 0 || setters.rival[key].length > 0;
}

/**
 * Drops field options the two teams cannot actually create. The UI uses the
 * returned field for the math and the `cleared` list to explain the change.
 */
export function sanitizeField(
  state: LabFieldState,
  setters: FieldSetters,
): { field: LabFieldState; cleared: FieldEffect[] } {
  const next: LabFieldState = { ...state };
  const cleared: FieldEffect[] = [];

  if (next.weather) {
    const mine = sideHasWeather(setters.mine, next.weather);
    const rival = sideHasWeather(setters.rival, next.weather);
    if (!mine && !rival) {
      cleared.push("weather");
      next.weather = null;
    } else {
      next.weatherOwner = forceOwner(next.weatherOwner, mine, rival);
    }
  }

  if (next.terrain) {
    const mine = sideHasTerrain(setters.mine, next.terrain);
    const rival = sideHasTerrain(setters.rival, next.terrain);
    if (!mine && !rival) {
      cleared.push("terrain");
      next.terrain = null;
    } else {
      next.terrainOwner = forceOwner(next.terrainOwner, mine, rival);
    }
  }

  if (next.trickRoom) {
    const mine = setters.mine.trickRoom.length > 0;
    const rival = setters.rival.trickRoom.length > 0;
    if (!mine && !rival) {
      cleared.push("trick-room");
      next.trickRoom = false;
    } else {
      next.trickRoomOwner = forceOwner(next.trickRoomOwner, mine, rival);
    }
  }

  if (next.tailwindMine && setters.mine.tailwind.length === 0) {
    cleared.push("tailwind-mine");
    next.tailwindMine = false;
  }
  if (next.tailwindRival && setters.rival.tailwind.length === 0) {
    cleared.push("tailwind-rival");
    next.tailwindRival = false;
  }
  if (next.unburdenMine && setters.mine.unburden.length === 0) {
    cleared.push("unburden-mine");
    next.unburdenMine = false;
  }
  if (next.unburdenRival && setters.rival.unburden.length === 0) {
    cleared.push("unburden-rival");
    next.unburdenRival = false;
  }

  if (next.reflectMine && setters.mine.reflect.length === 0) {
    cleared.push("reflect-mine");
    next.reflectMine = false;
  }
  if (next.reflectRival && setters.rival.reflect.length === 0) {
    cleared.push("reflect-rival");
    next.reflectRival = false;
  }
  if (next.lightScreenMine && setters.mine.lightScreen.length === 0) {
    cleared.push("light-screen-mine");
    next.lightScreenMine = false;
  }
  if (next.lightScreenRival && setters.rival.lightScreen.length === 0) {
    cleared.push("light-screen-rival");
    next.lightScreenRival = false;
  }
  if (
    next.auroraVeilMine &&
    (setters.mine.auroraVeil.length === 0 || next.weather !== "Snow")
  ) {
    cleared.push("aurora-veil-mine");
    next.auroraVeilMine = false;
  }
  if (
    next.auroraVeilRival &&
    (setters.rival.auroraVeil.length === 0 || next.weather !== "Snow")
  ) {
    cleared.push("aurora-veil-rival");
    next.auroraVeilRival = false;
  }
  if (next.helpingHandMine && setters.mine.helpingHand.length === 0) {
    cleared.push("helping-hand-mine");
    next.helpingHandMine = false;
  }
  if (next.helpingHandRival && setters.rival.helpingHand.length === 0) {
    cleared.push("helping-hand-rival");
    next.helpingHandRival = false;
  }
  if (next.friendGuardMine && setters.mine.friendGuard.length === 0) {
    cleared.push("friend-guard-mine");
    next.friendGuardMine = false;
  }
  if (next.friendGuardRival && setters.rival.friendGuard.length === 0) {
    cleared.push("friend-guard-rival");
    next.friendGuardRival = false;
  }
  if (next.intimidateMine && setters.mine.intimidate.length === 0) {
    cleared.push("intimidate-mine");
    next.intimidateMine = false;
  }
  if (next.intimidateRival && setters.rival.intimidate.length === 0) {
    cleared.push("intimidate-rival");
    next.intimidateRival = false;
  }

  const globals: {
    key: GlobalFieldKey;
    setter: GlobalSetterKey;
    effect: FieldEffect;
  }[] = [
    { key: "gravity", setter: "gravity", effect: "gravity" },
    { key: "fairyAura", setter: "fairyAura", effect: "fairy-aura" },
    { key: "darkAura", setter: "darkAura", effect: "dark-aura" },
    { key: "auraBreak", setter: "auraBreak", effect: "aura-break" },
    { key: "beadsOfRuin", setter: "beadsOfRuin", effect: "beads-of-ruin" },
    { key: "swordOfRuin", setter: "swordOfRuin", effect: "sword-of-ruin" },
    { key: "tabletsOfRuin", setter: "tabletsOfRuin", effect: "tablets-of-ruin" },
    { key: "vesselOfRuin", setter: "vesselOfRuin", effect: "vessel-of-ruin" },
  ];
  for (const entry of globals) {
    if (next[entry.key] && !hasGlobal(setters, entry.setter)) {
      cleared.push(entry.effect);
      next[entry.key] = false;
    }
  }

  return { field: next, cleared };
}

export function sameField(a: LabFieldState, b: LabFieldState): boolean {
  const keys = Object.keys(a) as (keyof LabFieldState)[];
  return keys.every((key) => a[key] === b[key]);
}
