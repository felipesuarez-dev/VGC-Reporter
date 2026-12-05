import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { TrendingDown, TrendingUp } from "lucide-react";
import { ipc } from "../../lib/ipc";
import { queryKeys } from "../../lib/queryKeys";
import type { Format, WeeklyUsageTrend } from "../../lib/types";
import { PanelLoading } from "../ui/PanelLoading";

/** Inline sparkline of a weekly series; gaps are weeks with too few teams. */
function Sparkline({ series, color }: { series: (number | null)[]; color: string }) {
  const values = series.filter((v): v is number => v !== null);
  const max = Math.max(1, ...values);
  const step = series.length > 1 ? 60 / (series.length - 1) : 0;
  const points = series
    .map((value, index) => (value === null ? null : `${index * step},${18 - (value / max) * 16}`))
    .filter(Boolean)
    .join(" ");
  return (
    <svg width="60" height="20" viewBox="0 0 60 20" aria-hidden className="shrink-0">
      <polyline points={points} fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

function Row({ trend, up }: { trend: WeeklyUsageTrend; up: boolean }) {
  const color = up ? "var(--success)" : "var(--danger)";
  return (
    <li className="flex items-center justify-between gap-2 py-1 text-xs">
      <span className="min-w-0 truncate" style={{ color: "var(--text)" }}>
        {trend.species}
      </span>
      <span className="flex items-center gap-2">
        <Sparkline series={trend.series} color={color} />
        <span className="w-14 text-right tabular-nums" style={{ color }}>
          {trend.change > 0 ? "+" : ""}
          {trend.change.toFixed(1)} pts
        </span>
      </span>
    </li>
  );
}

/**
 * Week-over-week movers with every source merged (labmaus, Limitless,
 * champteams, Smogon), unlike the single-source trending card.
 */
export function WeeklyTrendsCard({ format }: { format: Format }) {
  const { t } = useTranslation();
  const { data, isLoading } = useQuery({
    queryKey: queryKeys.metaTrends(format),
    queryFn: () => ipc.getMetaTrends(format),
    staleTime: 60 * 60 * 1000,
  });
  const reliable = data?.weeks.filter((week) => !week.insufficient).length ?? 0;

  return (
    <section className="card space-y-2">
      <div>
        <h2 className="text-sm font-semibold" style={{ color: "var(--text)" }}>
          {t("meta.weekly_trends")}
        </h2>
        <p className="text-[10px]" style={{ color: "var(--text-dim)" }}>
          {t("meta.weekly_trends_hint", { weeks: data?.weeks.length ?? 0 })}
        </p>
      </div>
      {isLoading ? (
        <PanelLoading variant="list" rows={4} compact />
      ) : reliable < 2 ? (
        <p className="text-xs" style={{ color: "var(--text-dim)" }}>
          {t("meta.weekly_trends_wait")}
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {(
            [
              [true, data?.rising ?? []],
              [false, data?.falling ?? []],
            ] as const
          ).map(([up, list]) => (
            <div key={String(up)}>
              <h3
                className="mb-1 flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide"
                style={{ color: up ? "var(--success)" : "var(--danger)" }}
              >
                {up ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
                {up ? t("meta.rising") : t("meta.falling")}
              </h3>
              <ul>
                {list.map((trend) => (
                  <Row key={trend.species} trend={trend} up={up} />
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
