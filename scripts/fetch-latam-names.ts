#!/usr/bin/env bun
/**
 * Builds src-tauri/data/names_es419.json: official Latin American Spanish
 * names (moves, abilities, items, natures, types) keyed by the English name.
 *
 * PokéAPI only has European Spanish, and the LatAm localization renamed many
 * things (Sitrus Berry: «Baya Zidra» in Spain, «Baya Citrón» in LatAm; Wave
 * Crash: «Envite Acuático» / «Acuatacleada»). Source: the Pokémon Champions
 * wiki at gamewith.ai, which publishes every entry in `es-mx` and `en` under
 * the same id (robots.txt allows these pages; only /api/ is disallowed).
 *
 * Polite by design: one request per second, resumable cache on disk.
 *   bun scripts/fetch-latam-names.ts            # fetch + write
 *   bun scripts/fetch-latam-names.ts --offline  # rebuild from the cache only
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const BASE = "https://gamewith.ai/pokemon-champions";
const ROOT = join(import.meta.dir, "..");
const CACHE_DIR = join(ROOT, ".cache", "latam-names");
const OUT = join(ROOT, "src-tauri", "data", "names_es419.json");
const UA = "Mozilla/5.0 (compatible; VGC-Reporter names script)";
const DELAY_MS = 1000;
const offline = process.argv.includes("--offline");

type Kind = "moves" | "abilities" | "items";

/** Title templates per kind and language; the capture is the entry name. */
const TITLE: Record<Kind, Record<"es-mx" | "en", RegExp>> = {
  moves: {
    "es-mx": /^Pokémon que aprenden el movimiento (.+?) \|/,
    en: /^Pokémon that learn the move (.+?) \|/,
  },
  abilities: {
    "es-mx": /^Pokémon con la habilidad (.+?) \|/,
    en: /^Pokémon with the Ability (.+?) \|/,
  },
  items: {
    "es-mx": /^(.+?) — /,
    en: /^(.+?) — /,
  },
};

export const key = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");

const decode = (text: string) =>
  text
    .replace(/&amp;/g, "&")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .trim();

export function titleOf(html: string): string | null {
  const match = /<title>([^<]*)<\/title>/.exec(html);
  return match ? decode(match[1]) : null;
}

export function nameFromTitle(kind: Kind, lang: "es-mx" | "en", title: string): string | null {
  return TITLE[kind][lang].exec(title)?.[1]?.trim() ?? null;
}

/** The JP-keyed dictionary every page embeds (natures, types, Pokémon...). */
export function embeddedDictionary(html: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const [, jp, value] of html.matchAll(/\\"([^\\"]{1,30})\\":\\"([^\\"]{1,60})\\"/g)) {
    if (/[぀-ヿ一-鿿]/.test(jp)) out.set(jp, value);
  }
  return out;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function get(path: string): Promise<string | null> {
  const file = join(CACHE_DIR, `${path.replace(/[^a-z0-9-]/gi, "_")}.html`);
  if (existsSync(file)) return readFileSync(file, "utf8");
  if (offline) return null;
  await sleep(DELAY_MS);
  const response = await fetch(`${BASE}/${path}`, { headers: { "User-Agent": UA } });
  if (!response.ok) {
    console.warn(`  ${response.status} ${path}`);
    return null;
  }
  const html = await response.text();
  writeFileSync(file, html);
  return html;
}

async function idsOf(kind: Kind): Promise<string[]> {
  const sitemap = (await get("es-mx/sitemap.xml")) ?? "";
  const pattern = new RegExp(`/es-mx/${kind}/([0-9a-z-]+)</loc>`, "g");
  return [...new Set([...sitemap.matchAll(pattern)].map((m) => m[1]))];
}

const NATURES = [
  "Hardy", "Lonely", "Brave", "Adamant", "Naughty", "Bold", "Docile", "Relaxed", "Impish", "Lax",
  "Timid", "Hasty", "Serious", "Jolly", "Naive", "Modest", "Mild", "Quiet", "Bashful", "Rash",
  "Calm", "Gentle", "Sassy", "Careful", "Quirky",
];
const TYPES = [
  "Normal", "Fire", "Water", "Electric", "Grass", "Ice", "Fighting", "Poison", "Ground", "Flying",
  "Psychic", "Bug", "Rock", "Ghost", "Dragon", "Dark", "Steel", "Fairy",
];

async function main() {
  mkdirSync(CACHE_DIR, { recursive: true });
  const result: Record<string, Record<string, string>> = {
    moves: {},
    abilities: {},
    items: {},
    natures: {},
    types: {},
  };
  const missing: string[] = [];
  for (const kind of ["moves", "abilities", "items"] as Kind[]) {
    const ids = await idsOf(kind);
    console.log(`${kind}: ${ids.length} entries`);
    for (const [i, id] of ids.entries()) {
      const [es, en] = [await get(`es-mx/${kind}/${id}`), await get(`en/${kind}/${id}`)];
      const esName = es && titleOf(es) ? nameFromTitle(kind, "es-mx", titleOf(es)!) : null;
      const enName = en && titleOf(en) ? nameFromTitle(kind, "en", titleOf(en)!) : null;
      if (esName && enName) result[kind][key(enName)] = esName;
      else missing.push(`${kind}/${id}`);
      if ((i + 1) % 50 === 0) console.log(`  ${i + 1}/${ids.length}`);
    }
  }
  // Natures and types: join the embedded JP dictionaries of one page per language.
  const [esList, enList] = [await get("es-mx/moves"), await get("en/moves")];
  if (esList && enList) {
    const es = embeddedDictionary(esList);
    const en = embeddedDictionary(enList);
    for (const [jp, english] of en) {
      const spanish = es.get(jp);
      if (!spanish) continue;
      if (NATURES.includes(english)) result.natures[key(english)] = spanish;
      if (TYPES.includes(english)) result.types[key(english)] = spanish;
    }
  }
  const sorted = Object.fromEntries(
    Object.entries(result).map(([kind, map]) => [
      kind,
      Object.fromEntries(Object.entries(map).sort(([a], [b]) => a.localeCompare(b))),
    ]),
  );
  writeFileSync(
    OUT,
    `${JSON.stringify({ source: `${BASE}/es-mx`, generated: new Date().toISOString().slice(0, 10), ...sorted }, null, 1)}\n`,
  );
  console.log(
    `wrote ${OUT}: ${Object.entries(sorted)
      .map(([k, v]) => `${k} ${Object.keys(v).length}`)
      .join(", ")}; missing ${missing.length}`,
  );
  if (missing.length) console.log(missing.slice(0, 20).join("\n"));
}

if (import.meta.main) await main();
