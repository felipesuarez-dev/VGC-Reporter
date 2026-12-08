import { describe, expect, it } from "vitest";
import { appLanguage, descriptionField, localName, migrateLanguage, nameField } from "./locale";

describe("locale", () => {
  it("defaults to LatAm and keeps Spain as its own language", () => {
    expect(appLanguage(null)).toBe("es-419");
    expect(appLanguage("es-419")).toBe("es-419");
    expect(appLanguage("es-CL")).toBe("es-419");
    expect(appLanguage("es")).toBe("es");
    expect(appLanguage("pt-BR")).toBe("pt");
    expect(appLanguage("de")).toBe("en");
  });

  it("reads the LatAm name and falls back to Spain, then English", () => {
    const sitrus = { en: "Sitrus Berry", es: "Baya Zidra", es419: "Baya Citrón", pt: "", it: "", fr: "" };
    expect(localName(sitrus, "es-419")).toBe("Baya Citrón");
    expect(localName(sitrus, "es")).toBe("Baya Zidra");
    expect(localName({ ...sitrus, es419: "" }, "es-419")).toBe("Baya Zidra");
    expect(localName(sitrus, "fr")).toBe("Sitrus Berry");
    expect(nameField("es-419")).toBe("es419");
    expect(descriptionField("es-419")).toBe("es");
  });

  it("moves existing Spanish users to LatAm once", () => {
    expect(migrateLanguage("es", false)).toEqual({ lang: "es-419", changed: true });
    expect(migrateLanguage("es", true)).toEqual({ lang: "es", changed: false });
    expect(migrateLanguage("en", false)).toEqual({ lang: "en", changed: false });
  });
});
