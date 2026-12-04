import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { PokemonSprite } from "../pokemon/PokemonSprite";
import type { PokemonUsage, SourceId } from "../../lib/types";

interface Props {
  rows: PokemonUsage[];
  primarySource?: SourceId | null;
  sourceLabel?: string | null;
  onSelect?: (species: string) => void;
  limit?: number;
}

function winRateColor(value: number | null | undefined): string {
  if (value == null) return "var(--text-dim)";
  if (value >= 51) return "var(--success, #22c55e)";
  if (value <= 49) return "var(--danger, #ef4444)";
  return "var(--text)";
}

/** Table view of the usage meta: every number with its sample and win rate. */
export function TopPokemonTable({
  rows,
  primarySource,
  sourceLabel,
  onSelect,
  limit = 40,
}: Props) {
  const { t, i18n } = useTranslation();
  const [sort, setSort] = useState<{ key: "name" | "usage" | "teams" | "wr" | "top8"; dir: 1 | -1 }>(
    { key: "usage", dir: -1 },
  );
  const sorted = useMemo(() => {
    const value = (row: PokemonUsage): number | string => {
      switch (sort.key) {
        case "name":
          return row.species.toLocaleLowerCase(i18n.language);
        case "teams":
          return row.count;
        case "wr":
          return row.win_rate ?? -1;
        case "top8":
          return row.top_cut_rate ?? -1;
        default:
          return row.usage_percent;
      }
    };
    return [...rows].sort((a, b) => {
      const av = value(a);
      const bv = value(b);
      const diff =
        typeof av === "string" && typeof bv === "string"
          ? av.localeCompare(bv)
          : Number(av) - Number(bv);
      return diff * sort.dir;
    });
  }, [rows, sort, i18n.language]);
  const visible = sorted.slice(0, limit);
  if (visible.length === 0) return null;
  const source = sourceLabel ?? primarySource ?? null;
  const toggle = (key: typeof sort.key) =>
    setSort((current) =>
      current.key === key
        ? { key, dir: current.dir === 1 ? -1 : 1 }
        : { key, dir: key === "name" ? 1 : -1 },
    );
  const header = (key: typeof sort.key, label: string, align = "left") => (
    <th
      className={`px-1 py-1 font-medium ${align === "right" ? "text-right" : ""}`}
      aria-sort={
        sort.key === key
          ? sort.dir === 1
            ? "ascending"
            : "descending"
          : "none"
      }
    >
      <button
        type="button"
        className="inline-flex items-center gap-1 hover:text-[var(--text)]"
        onClick={() => toggle(key)}
      >
        {label}
        <span className="text-[8px]" style={{ color: sort.key === key ? "var(--accent)" : "var(--text-dim)" }}>
          {sort.key === key ? (sort.dir === 1 ? "▲" : "▼") : "↕"}
        </span>
      </button>
    </th>
  );

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[38rem] text-left text-xs">
        <thead>
          <tr style={{ color: "var(--text-dim)" }}>
            <th className="px-1 py-1 font-medium">#</th>
            {header("name", t("meta.pokemon"))}
            {header("usage", t("meta.usage"), "right")}
            {header("teams", t("meta.teams"), "right")}
            {header("wr", t("meta.win_rate"), "right")}
            {header("top8", t("meta.top8"), "right")}
            <th className="px-1 py-1 font-medium">{t("meta.source")}</th>
          </tr>
        </thead>
        <tbody>
          {visible.map((row, index) => {
            const content = (
              <>
                <td className="px-1 py-1 tabular-nums" style={{ color: "var(--text-dim)" }}>
                  {index + 1}
                </td>
                <td className="px-1 py-1">
                  <span className="flex min-w-0 items-center gap-2">
                    <PokemonSprite
                      url={row.sprite_url}
                      fallbackUrl={row.sprite_fallback_url}
                      homeUrl={row.home_sprite_url}
                      name={row.species}
                      size={26}
                      variant="pixel"
                    />
                    <span className="truncate font-medium" style={{ color: "var(--text)" }}>
                      {row.species}
                    </span>
                  </span>
                </td>
                <td
                  className="px-1 py-1 text-right font-semibold tabular-nums"
                  style={{ color: "var(--accent)" }}
                >
                  {row.usage_percent.toFixed(1)}%
                </td>
                <td className="px-1 py-1 text-right tabular-nums" style={{ color: "var(--text-muted)" }}>
                  {row.count}
                </td>
                <td
                  className="px-1 py-1 text-right font-semibold tabular-nums"
                  style={{ color: winRateColor(row.win_rate) }}
                >
                  {row.win_rate != null ? `${row.win_rate.toFixed(1)}%` : "—"}
                </td>
                <td className="px-1 py-1 text-right tabular-nums" style={{ color: "var(--text-muted)" }}>
                  {row.top_cut_rate != null ? `${row.top_cut_rate.toFixed(1)}%` : "—"}
                </td>
                <td className="px-1 py-1" style={{ color: "var(--text-muted)" }}>
                  {source ? t(`sources.name_${source}`) : `${row.sources_covering}×`}
                </td>
              </>
            );
            return (
              <tr
                key={row.species}
                className="border-t transition-colors hover:bg-[var(--bg-elev-strong)]"
                style={{
                  borderColor: "var(--border)",
                  cursor: onSelect ? "pointer" : undefined,
                }}
                onClick={onSelect ? () => onSelect(row.species) : undefined}
              >
                {content}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
