import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import es from "../locales/es.json";
import en from "../locales/en.json";

const styles = readFileSync(resolve(process.cwd(), "src/styles.css"), "utf8");

describe("Umbreon, Zekrom and Reshiram themes", () => {
  it("keeps theme names clean and moves the description to a hint", () => {
    for (const locale of [es, en]) {
      expect(locale.ui.theme_umbreon).toBe("Umbreon");
      expect(locale.ui.theme_zekrom).toBe("Zekrom");
      expect(locale.ui.theme_reshiram).toBe("Reshiram");
      expect(locale.ui.theme_umbreon).not.toContain("(");
      expect(locale.ui.theme_zekrom).not.toContain("(");
      expect(locale.ui.theme_reshiram).not.toContain("(");
      expect(locale.ui.theme_umbreon_hint.length).toBeGreaterThan(10);
      expect(locale.ui.theme_zekrom_hint.length).toBeGreaterThan(10);
      expect(locale.ui.theme_reshiram_hint.length).toBeGreaterThan(10);
    }
    expect(es.ui.theme_umbreon_hint).toMatch(/amarill/i);
    expect(es.ui.theme_zekrom_hint).toMatch(/contraste/i);
    expect(es.ui.theme_reshiram_hint).toMatch(/claro/i);
  });

  it("defines true black Umbreon with yellow dividers", () => {
    expect(styles).toContain(":root.theme-umbreon");
    expect(styles).toContain("--bg: #000000");
    expect(styles).toContain("--border: #f5c542");
  });

  it("defines a real high-contrast Zekrom with electric blue dividers", () => {
    expect(styles).toContain(":root.theme-zekrom");
    expect(styles).toContain("--bg: #000308");
    expect(styles).toContain("--border: #00a2ff");
    expect(styles).toContain("--text: #ffffff");
  });

  it("defines a light high-contrast Reshiram with black dividers", () => {
    expect(styles).toContain(":root.theme-reshiram");
    expect(styles).toContain("--bg: #ffffff");
    expect(styles).toContain("--border: #000000");
    expect(styles).toContain("--text: #000000");
  });
});

type Rgb = [number, number, number];

function parseColor(raw: string): { rgb: Rgb; alpha: number } {
  const value = raw.trim();
  const hex = value.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    const digits =
      hex[1].length === 3
        ? hex[1]
            .split("")
            .map((c) => c + c)
            .join("")
        : hex[1];
    return {
      rgb: [0, 2, 4].map((i) => parseInt(digits.slice(i, i + 2), 16)) as Rgb,
      alpha: 1,
    };
  }
  const rgba = value.match(/rgba?\(([^)]+)\)/i);
  if (!rgba) throw new Error(`unsupported color: ${value}`);
  const parts = rgba[1].split(",").map((p) => Number.parseFloat(p.trim()));
  return { rgb: [parts[0], parts[1], parts[2]], alpha: parts[3] ?? 1 };
}

function over(fg: { rgb: Rgb; alpha: number }, bg: Rgb): Rgb {
  return fg.rgb.map((c, i) =>
    Math.round(c * fg.alpha + bg[i] * (1 - fg.alpha)),
  ) as Rgb;
}

function luminance([r, g, b]: Rgb): number {
  const channel = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrast(a: Rgb, b: Rgb): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function themeBlocks(): Array<{ selector: string; body: string }> {
  const out: Array<{ selector: string; body: string }> = [];
  const re = /(:root(?:\.[a-z0-9_-]+)?)\s*\{([^}]*)\}/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(styles))) {
    out.push({ selector: match[1], body: match[2] });
  }
  return out.filter(
    (block) =>
      block.body.includes("--bg:") && block.body.includes("--accent-soft:"),
  );
}

function token(body: string, name: string): string {
  const match = body.match(new RegExp(`${name}:\s*([^;]+);`));
  if (!match) throw new Error(`missing ${name}`);
  return match[1];
}

describe("theme contrast", () => {
  it("keeps the active segment and the muted text readable in every theme", () => {
    const blocks = themeBlocks();
    expect(blocks.length).toBeGreaterThanOrEqual(9);

    const failures: string[] = [];
    for (const block of blocks) {
      const bg = parseColor(token(block.body, "--bg")).rgb;
      const text = parseColor(token(block.body, "--text"));
      const muted = parseColor(token(block.body, "--text-muted"));
      const soft = over(parseColor(token(block.body, "--accent-soft")), bg);
      const textOnSoft = contrast(
        text.alpha < 1 ? over(text, soft) : text.rgb,
        soft,
      );
      const mutedOnBg = contrast(
        muted.alpha < 1 ? over(muted, bg) : muted.rgb,
        bg,
      );
      if (textOnSoft < 4.5) {
        failures.push(
          `${block.selector}: text sobre accent-soft = ${textOnSoft.toFixed(2)}`,
        );
      }
      if (mutedOnBg < 4.5) {
        failures.push(
          `${block.selector}: text-muted sobre bg = ${mutedOnBg.toFixed(2)}`,
        );
      }
    }

    expect(failures).toEqual([]);
  });
});
