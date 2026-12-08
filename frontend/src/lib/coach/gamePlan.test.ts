import { describe, expect, it } from "vitest";
import type { TranslationTable } from "../types";
import { nameLocalizer, parseGamePlan, renderGamePlan, wrongLanguage } from "./gamePlan";

// The plan the Coach saved in 0.9.5 with the app in Spanish.
const ENGLISH_NOTES =
  "Grassy Spam core (Rillaboom + Sneasler + Heatran-Mega) with Whimsicott Tailwind/Encore support, Incineroar Intimidate/Fake Out/Parting Shot pivot, Regidrago Dragon Pulse/Draco Meteor cleaner under Tailwind. Heatran-Mega is the sole Mega. Leads: Rillaboom + Whimsicott (Grassy Terrain + Tailwind T1) or Rillaboom + Sneasler (immediate pressure). vs Trick Room: Whimsicott Encore + Incineroar Parting Shot.";
const SPANISH =
  "Rillaboom pone el campo de hierba y Whimsicott el Viento Afín en el turno 1; con eso Sneasler y Regidrago atacan primero. Contra Espacio Raro, Otra Vez sobre el que lo usa.";

const entry = (en: string, es: string) => ({ en, es, fr: "", it: "", pt: "", es419: "" });
const TABLE: TranslationTable = {
  moves: {
    partingshot: entry("Parting Shot", "Última Palabra"),
    tailwind: entry("Tailwind", "Viento Afín"),
    fakeout: entry("Fake Out", "Sorpresa"),
  },
  abilities: { intimidate: entry("Intimidate", "Intimidación") },
  items: {},
} as unknown as TranslationTable;

describe("wrongLanguage", () => {
  it("flags the English plan of 0.9.5 for a Spanish app", () => {
    expect(wrongLanguage(ENGLISH_NOTES, "es")).toBe(true);
  });

  it("accepts a Spanish plan, and anything when the app is in English", () => {
    expect(wrongLanguage(SPANISH, "es")).toBe(false);
    expect(wrongLanguage(ENGLISH_NOTES, "en")).toBe(false);
  });
});

describe("nameLocalizer", () => {
  it("swaps English names for the official ones, whole words only", () => {
    const localize = nameLocalizer(TABLE, "es", [["Adamant", "Firme"]]);
    expect(localize("Incineroar: Intimidate, Fake Out y Parting Shot; Firme o Adamant")).toBe(
      "Incineroar: Intimidación, Sorpresa y Última Palabra; Firme o Firme",
    );
    expect(localize("Tailwinds")).toBe("Tailwinds");
  });
});

describe("renderGamePlan", () => {
  it("writes headings, the team table and the sections as Markdown", () => {
    const plan = parseGamePlan({
      summary: "Equipo de campo de hierba.",
      roles: [{ species: "Rillaboom", role: "Sorpresa | y campo" }],
      leads: [{ lead: ["Rillaboom", "Whimsicott"], when: "Por defecto", why: "Viento Afín en T1" }],
      matchups: [{ threat: "Espacio Raro", answer: "Otra Vez" }],
      tips: ["Guarda a Regidrago para el final"],
    });
    const md = renderGamePlan({
      name: "Grassy",
      plan,
      members: [
        {
          species: "Rillaboom",
          item: "Chaleco Asalto",
          ability: "Herbogénesis",
          nature: "Firme",
          moves: ["Sorpresa", "Fitoimpulso"],
          stat_points: { hp: 0, atk: 32, def: 0, spa: 0, spd: 32, spe: 2 },
        },
      ],
    });
    expect(md).toContain("## Game plan: Grassy");
    expect(md).toContain("| **Rillaboom** | Chaleco Asalto | Herbogénesis | Firme | Sorpresa, Fitoimpulso | 0 / 32 / 0 / 0 / 32 / 2 |");
    expect(md).toContain("| **Rillaboom + Whimsicott** | Por defecto | Viento Afín en T1 |");
    expect(md).toContain("- **Rillaboom**: Sorpresa | y campo");
    expect(md).toContain("### Reminders\n\n- Guarda a Regidrago para el final");
  });

  it("drops an empty game_plan", () => {
    expect(parseGamePlan({ roles: [], tips: [""] })).toBeNull();
    expect(parseGamePlan("text")).toBeNull();
  });
});
