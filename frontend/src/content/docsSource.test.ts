import { describe, expect, it } from "vitest";
import {
  DOC_BY_FILE,
  DOC_GROUPS,
  DOC_PAGES,
  findDoc,
  resolveDocLink,
} from "./docsSource";

describe("docsSource", () => {
  it("loads the real Markdown files from docs/", () => {
    expect(DOC_PAGES.length).toBeGreaterThanOrEqual(40);
    expect(DOC_BY_FILE.has("technical_docs/backend/architecture.md")).toBe(true);
    expect(DOC_BY_FILE.has("user_docs/README.md")).toBe(true);
    expect(findDoc("tecnica/backend/architecture")?.title).toContain("Backend");
  });

  it("keeps slugs unique and metadata useful", () => {
    expect(new Set(DOC_PAGES.map((page) => page.slug)).size).toBe(DOC_PAGES.length);
    for (const page of DOC_PAGES) {
      expect(page.title.length).toBeGreaterThan(0);
      expect(page.summary.length).toBeGreaterThan(0);
      expect(page.markdown.length).toBeGreaterThan(80);
    }
  });

  it("groups the pages in navigation order", () => {
    expect(DOC_GROUPS.map((group) => group.id)).toEqual([
      "usuario",
      "tecnica",
      "versiones",
    ]);
    expect(DOC_GROUPS.every((group) => group.pages.length > 0)).toBe(true);
    expect(DOC_GROUPS.every((group) => group.subgroups.length > 0)).toBe(true);
  });

  it("resolves relative Markdown links to in-app pages", () => {
    expect(resolveDocLink("user_docs/README.md", "./panel.md")).toEqual({
      slug: "usuario/panel",
      hash: "",
    });
    expect(resolveDocLink("README.md", "./technical_docs/README.md")).toEqual({
      slug: "tecnica",
      hash: "",
    });
    expect(
      resolveDocLink("technical_docs/README.md", "./backend/architecture.md#capas"),
    ).toEqual({
      slug: "tecnica/backend/architecture",
      hash: "capas",
    });
  });
});
