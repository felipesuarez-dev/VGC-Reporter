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
  const { t } = useTranslation();
  const visible = rows.slice(0, limit);
  if (visible.length === 0) return null;
  const source = sourceLabel ?? primarySource ?? null;

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[38rem] text-left text-xs">
        <thead>
          <tr style={{ color: "var(--text-dim)" }}>
            <th className="px-1 py-1 font-medium">#</th>
            <th className="px-1 py-1 font-medium">{t("meta.pokemon")}</th>
            <th className="px-1 py-1 text-right font-medium">{t("meta.usage")}</th>
            <th className="px-1 py-1 text-right font-medium">{t("meta.teams")}</th>
            <th className="px-1 py-1 text-right font-medium">{t("meta.win_rate")}</th>
            <th className="px-1 py-1 text-right font-medium">{t("meta.top8")}</th>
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
