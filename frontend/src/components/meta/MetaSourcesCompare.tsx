import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { AlertTriangle } from "lucide-react";
import { compareUsage } from "../../lib/meta/compare";
import type { SourceView } from "../../lib/types";

interface Props {
  views: SourceView[];
  primarySource?: string | null;
}

export function MetaSourcesCompare({ views, primarySource }: Props) {
  const { t } = useTranslation();
  const columns = useMemo(
    () => views.filter((view) => view.usage.length > 0),
    [views],
  );
  const comparison = useMemo(() => compareUsage(columns), [columns]);

  if (columns.length < 2) {
    return (
      <div className="card text-sm" style={{ color: "var(--text-muted)" }}>
        {t("meta.compare_needs_two")}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="card space-y-1">
        <h3 className="text-sm font-semibold" style={{ color: "var(--text)" }}>
          {t("meta.compare_title")}
        </h3>
        <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
          {t("meta.compare_hint")}
        </p>
        <p
          className="flex items-center gap-1 text-[11px]"
          style={{ color: comparison.diverging > 0 ? "var(--warning)" : "var(--text-dim)" }}
        >
          <AlertTriangle size={12} />
          {t("meta.compare_diverging", {
            count: comparison.diverging,
            pct: comparison.divergencePct,
          })}
        </p>
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full min-w-[34rem] text-left text-xs">
          <thead>
            <tr style={{ color: "var(--text-dim)" }}>
              <th className="px-2 py-1 font-medium">{t("meta.pokemon")}</th>
              {comparison.sources.map((source) => (
                <th key={source} className="px-2 py-1 text-right font-medium">
                  {t(`sources.name_${source}`)}
                  {source === primarySource && (
                    <span className="ml-1 text-[9px]" style={{ color: "var(--accent)" }}>
                      ★
                    </span>
                  )}
                </th>
              ))}
              <th className="px-2 py-1 text-right font-medium">
                {t("meta.divergence")}
              </th>
            </tr>
          </thead>
          <tbody>
            {comparison.rows.map((row) => (
              <tr
                key={row.species}
                className="border-t"
                style={{ borderColor: "var(--border)" }}
              >
                <td className="px-2 py-1 font-medium" style={{ color: "var(--text)" }}>
                  {row.species}
                </td>
                {comparison.sources.map((source) => {
                  const cell = row.cells[source];
                  return (
                    <td
                      key={source}
                      className="px-2 py-1 text-right tabular-nums"
                      style={{
                        color: cell?.usage != null ? "var(--text)" : "var(--text-dim)",
                      }}
                    >
                      {cell?.usage != null ? `${cell.usage.toFixed(1)}%` : "—"}
                      {cell?.winRate != null && (
                        <span className="ml-1 text-[9px]" style={{ color: "var(--text-dim)" }}>
                          WR {cell.winRate.toFixed(1)}
                        </span>
                      )}
                    </td>
                  );
                })}
                <td
                  className="px-2 py-1 text-right font-semibold tabular-nums"
                  style={{
                    color:
                      row.divergence >= comparison.divergencePct
                        ? "var(--warning)"
                        : "var(--text-dim)",
                  }}
                >
                  {row.divergence > 0 ? `${row.divergence.toFixed(1)} pp` : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
