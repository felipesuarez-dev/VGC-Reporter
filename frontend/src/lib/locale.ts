/**
 * App languages. `es-419` (Latin American Spanish) is the default since
 * 0.10.0; `es` stays as European Spanish. The game uses different official
 * names in each (Sitrus Berry: «Baya Citrón» in LatAm, «Baya Zidra» in Spain).
 */
export const APP_LANGUAGES = ["es-419", "es", "en", "pt", "it", "fr"] as const;
export type AppLanguage = (typeof APP_LANGUAGES)[number];
export const DEFAULT_LANGUAGE: AppLanguage = "es-419";

/** Field of a `LocalizedName` for each app language. */
export type NameField = "en" | "es" | "es419" | "pt" | "it" | "fr";

/** Normalizes any stored or browser code to an app language. */
export function appLanguage(raw: string | null | undefined): AppLanguage {
  if (!raw) return DEFAULT_LANGUAGE;
  const lower = raw.toLowerCase();
  if (lower === "es-419" || lower.startsWith("es-mx") || lower.startsWith("es-cl") || lower.startsWith("es-ar")) {
    return "es-419";
  }
  const head = lower.slice(0, 2);
  if (head === "es") return lower === "es-es" || lower === "es" ? "es" : "es-419";
  return (APP_LANGUAGES as readonly string[]).includes(head) ? (head as AppLanguage) : "en";
}

export function nameField(raw: string | null | undefined): NameField {
  const lang = appLanguage(raw);
  return lang === "es-419" ? "es419" : lang;
}

type Names = Partial<Record<NameField, string>> & { en: string };

/** The name in the app language: LatAm falls back to Spain, then English. */
export function localName(entry: Names | null | undefined, raw: string | null | undefined): string {
  if (!entry) return "";
  const field = nameField(raw);
  return entry[field] || (field === "es419" ? entry.es : "") || entry.en;
}

/** Descriptions only exist in `es`; LatAm reads those. */
export function descriptionField(raw: string | null | undefined): Exclude<NameField, "es419"> {
  const field = nameField(raw);
  return field === "es419" ? "es" : field;
}

/**
 * One-time move of "es" users to LatAm (Felipe's decision for 0.10.0).
 * Returns the language to use and whether it changed.
 */
export function migrateLanguage(stored: string | null, alreadyMigrated: boolean): { lang: AppLanguage; changed: boolean } {
  if (!alreadyMigrated && stored === "es") return { lang: "es-419", changed: true };
  return { lang: appLanguage(stored), changed: false };
}
