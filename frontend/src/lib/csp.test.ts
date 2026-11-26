import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const html = readFileSync(resolve(process.cwd(), "index.html"), "utf8");

describe("content security policy", () => {
  it("ships no inline scripts, so script-src 'self' holds", () => {
    const inlineScripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>/gi)];
    expect(inlineScripts.map((match) => match[0])).toEqual([]);
  });

  it("loads the theme bootstrap as a classic external script", () => {
    expect(html).toContain('<script src="/theme-boot.js"></script>');
  });
});
