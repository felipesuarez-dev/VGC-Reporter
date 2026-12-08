import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import es419 from "./locales/es-419.json";
import es from "./locales/es.json";
import en from "./locales/en.json";
import pt from "./locales/pt.json";
import it from "./locales/it.json";
import fr from "./locales/fr.json";
import { APP_LANGUAGES, migrateLanguage } from "./lib/locale";

/** Set once "es" users were moved to LatAm (0.10.0), so a later choice of
 * European Spanish is respected. */
const MIGRATED_KEY = "lang_es419_migrated";

function initialLanguage(): string {
  if (typeof window === "undefined") return "es-419";
  const { lang, changed } = migrateLanguage(
    localStorage.getItem("lang"),
    localStorage.getItem(MIGRATED_KEY) === "1",
  );
  localStorage.setItem(MIGRATED_KEY, "1");
  if (changed) localStorage.setItem("lang", lang);
  return lang;
}

i18n.use(initReactI18next).init({
  resources: {
    "es-419": { translation: es419 },
    es: { translation: es },
    en: { translation: en },
    pt: { translation: pt },
    it: { translation: it },
    fr: { translation: fr },
  },
  lng: initialLanguage(),
  // LatAm reads Spain's text for any key it does not override, then English.
  fallbackLng: { "es-419": ["es", "en"], default: ["en"] },
  supportedLngs: [...APP_LANGUAGES],
  // Keep "es-419" whole instead of collapsing it to "es".
  load: "currentOnly",
  interpolation: { escapeValue: false },
});

export default i18n;
