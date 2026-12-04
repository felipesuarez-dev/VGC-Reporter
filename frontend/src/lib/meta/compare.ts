import { canonicalSpeciesId } from "../types";
import type { PokemonUsage, SourceView } from "../types";

export interface ComparisonCell {
  usage: number | null;
  winRate: number | null;
  teams: number | null;
}

export interface UsageComparisonRow {
  species: string;
  cells: Record<string, ComparisonCell>;
  /** Difference between the highest and lowest reported usage, in points. */
  divergence: number;
}

export interface UsageComparison {
  sources: string[];
  rows: UsageComparisonRow[];
  /** Rows whose sources disagree by at least `divergencePct`. */
  diverging: number;
  divergencePct: number;
}

const EMPTY: ComparisonCell = { usage: null, winRate: null, teams: null };

/**
 * Compare each source's own usage list without averaging anything.
 *
 * A species missing from a source stays `null` there, not 0: the source may
 * simply not publish it, and turning absence into a zero would invent a
 * disagreement. Divergence only compares the sources that actually report the
 * species.
 */
export function compareUsage(
  columns: SourceView[],
  opts: { top?: number; divergencePct?: number } = {},
): UsageComparison {
  const top = opts.top ?? 40;
  const divergencePct = opts.divergencePct ?? 8;
  const sources = columns.map((c) => c.provenance.source);
  const rows = new Map<string, UsageComparisonRow>();
  const display = new Map<string, string>();

  for (const column of columns) {
    for (const row of column.usage) {
      const key = canonicalSpeciesId(row.species);
      if (!key) continue;
      display.set(key, display.get(key) ?? row.species);
      const entry = rows.get(key) ?? {
        species: row.species,
        cells: Object.fromEntries(
          columns.map((column) => [column.provenance.source, { ...EMPTY }]),
        ),
        divergence: 0,
      };
      entry.cells[column.provenance.source] = {
        usage: row.usage_percent,
        winRate: row.win_rate ?? null,
        teams: row.count ?? null,
      };
      rows.set(key, entry);
    }
  }

  const out = [...rows.entries()].map(([key, row]) => {
    const values = Object.values(row.cells)
      .map((c) => c.usage)
      .filter((v): v is number => v != null);
    const divergence =
      values.length >= 2 ? Math.max(...values) - Math.min(...values) : 0;
    return { ...row, species: display.get(key) ?? row.species, divergence };
  });

  out.sort((a, b) => maxUsage(b) - maxUsage(a) || a.species.localeCompare(b.species));
  const truncated = out.slice(0, top);
  return {
    sources,
    rows: truncated,
    diverging: truncated.filter((r) => r.divergence >= divergencePct).length,
    divergencePct,
  };
}

function maxUsage(row: UsageComparisonRow): number {
  return Math.max(
    ...Object.values(row.cells)
      .map((c) => c.usage)
      .filter((v): v is number => v != null),
    0,
  );
}

/** Usage rows for one source view, or the merged snapshot when there is none. */
export function usageForSource(
  views: SourceView[],
  source: string | null,
): PokemonUsage[] {
  if (!source) return [];
  return views.find((v) => v.provenance.source === source)?.usage ?? [];
}

export { EMPTY as EMPTY_COMPARISON_CELL };
