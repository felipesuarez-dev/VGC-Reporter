#!/usr/bin/env bun
/**
 * Check the identifiers in `domain/format.rs` against the live upstreams.
 *
 * Two of those identifiers were silently wrong for months and nobody noticed,
 * because each failure degraded into a fallback that still returned
 * *something*:
 *
 *   - `default_smogon_slug` returned `gen9vgc2026regmb`, but Smogon publishes
 *     the Champions ladders under a `gen9champions` prefix. Every request
 *     404'd, so that source never contributed a single number.
 *   - `default_labmaus_name` mapped M-B onto M-A's label as a workaround for
 *     labmaus not having published an M-B label yet. It has since published
 *     one and dropped M-A entirely, so the workaround outlived its reason.
 *
 * Run this before tagging a release. A red line here is a source that is
 * about to go quiet in production.
 */

// labmaus serves its certificate WITHOUT the Sectigo intermediate, and Bun
// (like rustls) does not AIA-fetch the missing link, so a plain fetch fails
// with "unable to verify the first certificate" — the same failure Regla 6 in
// the repo TLS note documents. The app bundles that intermediate for reqwest; hand Bun
// the same file so this script sees what the app sees.
// (NODE_EXTRA_CA_CERTS is read at process start, so setting it here is too
// late — it has to go through the per-request `tls` option.)
const LABMAUS_CA = await Bun.file(
  new URL("../src-tauri/certs/sectigo-r36.pem", import.meta.url),
).text();

const LABMAUS = "https://labmaus.net";
const CHAMPTEAMS = "https://champteams.gg";
const SMOGON = "https://www.smogon.com/stats";

/** Mirrors Format::default_labmaus_name / default_smogon_slug. */
const EXPECTED = [
  // M-D has no static snapshot: its ids come from the dynamic catalog
  // (regulation_service::dynamic_snapshot); Smogon keys it by season year.
  { format: "M-D", labmaus: "Regulation Set M-D", smogon: "gen9championsvgc2027regmd" },
  { format: "M-C", labmaus: "Regulation Set M-C", smogon: "gen9championsvgc2026regmc" },
  { format: "M-B", labmaus: "Regulation Set M-B", smogon: "gen9championsvgc2026regmb" },
  { format: "M-A", labmaus: "Regulation Set M-A", smogon: "gen9championsvgc2026regma" },
];

/** Mirror of `named_codes` in services/labmaus_regulation.rs. */
function namesOnly(name: string, code: string): boolean {
  const codes = new Set<string>();
  for (const m of name.matchAll(/(?:^|[^a-z0-9])m(?:\s*-\s*)?([a-z])(?=[^a-z0-9]|$)/gi)) {
    codes.add(`M-${m[1].toUpperCase()}`);
  }
  return codes.size === 1 && codes.has(code);
}

let failures = 0;
/** labmaus label counts, kept to check the regulation in force later. */
let labmausLabels: Map<string, number> | null = null;
const ok = (m: string) => console.log(`  ok    ${m}`);
const warn = (m: string) => console.log(`  warn  ${m}`);
const bad = (m: string) => {
  console.log(`  FAIL  ${m}`);
  failures++;
};

async function fetchJson(url: string, headers: Record<string, string> = {}, ca?: string) {
  const res = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(45_000),
    ...(ca ? { tls: { ca } } : {}),
  } as RequestInit);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function probeLabmaus() {
  console.log("\nlabmaus — regulation labels");
  let rows: Array<{ regulation?: string }>;
  try {
    rows = (await fetchJson(
      `${LABMAUS}/api/completed_tournaments`,
      { Origin: LABMAUS, Referer: `${LABMAUS}/`, Accept: "application/json" },
      LABMAUS_CA,
    )) as Array<{ regulation?: string }>;
  } catch (e) {
    if (String(e).includes("certificate")) {
      bad(
        [
          `completed_tournaments TLS failure: ${e}`,
          "        labmaus omits its intermediate certificate. Check that",
          "        src-tauri/certs/sectigo-r36.pem still matches what the server",
          "        serves (Regla 6) — if it rotated, the app loses this source.",
        ].join("\n"),
      );
    } else {
      bad(`completed_tournaments unreachable: ${e}`);
    }
    return;
  }

  const counts = new Map<string, number>();
  for (const r of rows) {
    if (r.regulation) counts.set(r.regulation, (counts.get(r.regulation) ?? 0) + 1);
  }
  console.log(`  live labels: ${[...counts].map(([k, v]) => `${k} (${v})`).join(", ") || "none"}`);
  labmausLabels = counts;

  for (const { format, labmaus } of EXPECTED) {
    const seen = counts.get(labmaus) ?? 0;
    // Same rule as services/labmaus_regulation.rs: before labmaus publishes a
    // set's label, its events are matched by title under other labels.
    const named = rows.filter((r: { name?: string }) => namesOnly(r.name ?? "", format)).length;
    if (seen > 0) ok(`${format} -> "${labmaus}" (${seen} tournaments)`);
    else if (format === "M-A") warn(`${format} -> "${labmaus}" absent (expected: closed set)`);
    else if (named > 0) warn(`${format} -> "${labmaus}" not published yet; ${named} tournaments named ${format} under other labels (title fallback active)`);
    else bad(`${format} -> "${labmaus}" returns nothing and no tournament names ${format}; the label may have been renamed`);
  }
}

async function probeSmogon() {
  console.log("\nsmogon — chaos slugs");
  let index: string;
  try {
    index = await (await fetch(`${SMOGON}/`, { signal: AbortSignal.timeout(45_000) })).text();
  } catch (e) {
    bad(`stats index unreachable: ${e}`);
    return;
  }
  const months = [...index.matchAll(/20\d{2}-\d{2}/g)].map((m) => m[0]).sort();
  const latest = months.at(-1);
  if (!latest) {
    bad("no month directories found");
    return;
  }
  console.log(`  latest published month: ${latest}`);

  let listing: string;
  try {
    listing = await (
      await fetch(`${SMOGON}/${latest}/chaos/`, { signal: AbortSignal.timeout(45_000) })
    ).text();
  } catch (e) {
    bad(`chaos listing unreachable: ${e}`);
    return;
  }

  for (const { format, smogon } of EXPECTED) {
    if (listing.includes(smogon)) ok(`${format} -> ${smogon}`);
    // Smogon publishes a month in arrears, so a current regulation legitimately
    // has no file yet. That is not a broken identifier.
    else warn(`${format} -> ${smogon} not in ${latest} (normal until the month closes)`);
  }
  if (/gen9vgc2026reg/.test(listing)) {
    bad("a gen9vgc2026reg* slug exists upstream; the champions prefix may have changed");
  }
}

async function probeChampteams() {
  console.log("\nchampteams — declared regulation");
  let list: { formula?: string; snapshotDate?: string; dataRange?: Record<string, unknown> };
  try {
    list = (await fetchJson(`${CHAMPTEAMS}/api/tier-list`, {
      Accept: "application/json",
      "User-Agent": "VGC-Reporter/0.4 (+https://github.com/PumaSoft-dev/VGC-Reporter)",
    })) as typeof list;
  } catch (e) {
    warn(`tier-list unreachable (${e}); the merge drops it and carries on`);
    return;
  }
  const declared = list.formula?.match(/M-[A-Z](?![A-Za-z0-9])/)?.[0] ?? null;
  const range = list.dataRange ?? {};
  console.log(`  snapshot ${list.snapshotDate ?? "?"} · range ${range.earliest ?? "?"} → ${range.latest ?? "?"}`);
  console.log(`  ${range.tournamentCount ?? 0} tournaments, ${range.teamCount ?? 0} teams`);
  if (declared) ok(`declares ${declared} — the UI will label it as such`);
  else warn("declares no regulation; the merge treats it as out-of-period");
}

async function probeOfficialCalendar() {
  console.log("\nofficial — regulation calendar + roster");
  const listUrl = "https://champions-news.pokemon-home.com/en/json/list.json";
  let list: {
    data?: Array<{ title?: string; infoKind?: number; link?: string; pubAt?: number; stAt?: number }>;
  };
  try {
    list = await (await fetch(listUrl, { signal: AbortSignal.timeout(45_000) })).json();
  } catch (e) {
    bad(`official news list unreachable: ${e}`);
    return;
  }
  const items = list.data ?? [];
  const latest = (a: { pubAt?: number; stAt?: number }, b: { pubAt?: number; stAt?: number }) =>
    (a.pubAt ?? a.stAt ?? 0) - (b.pubAt ?? b.stAt ?? 0);
  const monthIndex = (name: string) =>
    ["january","february","march","april","may","june","july","august","september","october","november","december"].indexOf(name.toLowerCase());
  const durationOf = (source: string): [number, number] | null => {
    const re = /(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),\s+(\d{4}),?\s+at\s+(\d{2}):(\d{2})\s+UTC/g;
    const stamps: number[] = [];
    for (const m of source.matchAll(re)) {
      stamps.push(Date.UTC(Number(m[3]), monthIndex(m[1]), Number(m[2]), Number(m[4]), Number(m[5])));
      if (stamps.length === 2) break;
    }
    return stamps.length === 2 ? [stamps[0], stamps[1]] : null;
  };
  const regulations = items
    .filter((i) => i.infoKind === 12 && /Regulation Set M-[A-Z]/i.test(i.title ?? ""))
    .sort(latest);
  const season = items
    .filter((i) => i.infoKind === 11 && /Season M-\d+/i.test(i.title ?? ""))
    .sort(latest)
    .at(-1);
  if (regulations.length === 0) {
    bad("no official regulation notice found");
    return;
  }
  const base = "https://champions-news.pokemon-home.com/en/";
  const now = Date.now();
  let html = "";
  let regTitle = "";
  let regIsActive = false;
  // A newly announced set can be a preview without full details or roster.
  // Check the set in force first; only fall back to the newest article.
  for (const item of [...regulations].reverse().slice(0, 3)) {
    if (!item.link) continue;
    const url = item.link.startsWith("http") ? item.link : base + item.link;
    let page: string;
    try {
      page = await (await fetch(url, { signal: AbortSignal.timeout(45_000) })).text();
    } catch (e) {
      console.log(`  warn  official regulation page unreachable: ${e}`);
      continue;
    }
    const duration = durationOf(page);
    if (duration) {
      const code = page.match(/Regulation Set (M-[A-Z])/i)?.[1] ?? "?";
      const state =
        duration[0] <= now && now < duration[1] ? "in force" : "upcoming/closed";
      console.log(
        `  seen  ${code} ${new Date(duration[0]).toISOString().slice(0, 10)} → ${new Date(duration[1]).toISOString().slice(0, 10)} (${state})`,
      );
    }
    if (!html) {
      html = page;
      regTitle = item.title ?? "";
    }
    if (duration && duration[0] <= now && now < duration[1]) {
      html = page;
      regTitle = item.title ?? "";
      regIsActive = true;
      break;
    }
  }
  if (!html) {
    bad("no official regulation page could be read");
    return;
  }
  ok(`regulation in force: ${regTitle}${regIsActive ? "" : " (preview, not started yet)"}`);
  if (season?.title) ok(`latest season article: ${season.title}`);
  const code = html.match(/Regulation Set (M-[A-Z])/i)?.[1];
  if (!code) bad("regulation code missing from official page");
  else ok(`regulation code: ${code}`);
  // A set the app derives at runtime (M-D, M-E…) is not in EXPECTED. labmaus
  // labels it some days after it starts, so absence is a warning, not a FAIL.
  if (code && labmausLabels && !EXPECTED.some((e) => e.format === code)) {
    const label = `Regulation Set ${code}`;
    const seen = labmausLabels.get(label) ?? 0;
    if (seen > 0) ok(`labmaus labels the set in force: "${label}" (${seen} tournaments)`);
    else warn(`labmaus has no "${label}" tournaments yet (normal in the first days of a set)`);
  }
  const itemsUrl = html.match(
    /href="(https:\/\/web-view\.app\.pokemonchampions\.jp\/[^"]*item\.html)"/i,
  )?.[1];
  if (!itemsUrl) {
    warn("eligible items link missing; the app keeps the previous item list");
  } else {
    try {
      const page = await (await fetch(itemsUrl, { signal: AbortSignal.timeout(45_000) })).text();
      const items = [...page.matchAll(/<p>\s*・\s*([^<]+?)\s*<\/p>/g)];
      if (items.length === 0) bad("official items page parsed empty; the parser in official_regulation_client.rs is stale");
      else ok(`official items: ${items.length} eligible held items`);
    } catch (e) {
      warn(`official items page unreachable: ${e}`);
    }
  }
  const rosterUrl = html.match(
    /href="(https:\/\/web-view\.app\.pokemonchampions\.jp\/[^"]*pokemon\.html)"/i,
  )?.[1];
  if (!rosterUrl) {
    if (regIsActive) bad("eligible roster link missing from the active regulation page");
    else console.log("  skip  eligible roster not published yet (preview article)");
    return;
  }
  try {
    const roster = await (
      await fetch(rosterUrl, { signal: AbortSignal.timeout(45_000) })
    ).text();
    const names = [...roster.matchAll(/\["\d{4}-\d{3}",\s*\d+,\s*"([^"]+)"\]/g)].map(
      (m) => m[1],
    );
    if (names.length === 0) bad("official roster parsed empty");
    else ok(`official roster: ${names.length} eligible entries`);
  } catch (e) {
    bad(`official roster unreachable: ${e}`);
  }
}

console.log("Probing the live data sources against the identifiers in format.rs");
await probeLabmaus();
await probeSmogon();
await probeChampteams();
await probeOfficialCalendar();

if (failures > 0) {
  console.error(`\n${failures} identifier(s) look wrong. Fix format.rs before tagging.`);
  process.exit(1);
}
console.log("\nAll source identifiers resolve.");
