import { useTranslation } from "react-i18next";
import { RefreshCw, Clock, Database, AlertTriangle, CheckCircle2 } from "lucide-react";
import { formatDateTime } from "../../lib/formatDate";
import type { MetaOverview, RegulationChange, SourceProvenance } from "../../lib/types";

interface Props {
  overview: MetaOverview;
  transition?: RegulationChange | null;
  onRefresh?: () => void;
  isFetching?: boolean;
}

type SourceState = "ok" | "empty" | "error" | "stale";

function stateOf(source: SourceProvenance): SourceState {
  if (!source.available) return "error";
  if (!source.matches_active_format) return "stale";
  if (source.sample?.teams === 0 && source.teams === 0 && source.tournaments === 0) {
    return "empty";
  }
  return "ok";
}

const STATE_COLOR: Record<SourceState, string> = {
  ok: "var(--success, #22c55e)",
  empty: "var(--text-dim)",
  error: "var(--danger, #ef4444)",
  stale: "var(--warning)",
};

export function DataProcessingCard({ overview, transition, onRefresh, isFetching }: Props) {
  const { t, i18n } = useTranslation();
  const generated = overview.generated_at
    ? formatDateTime(overview.generated_at, i18n.language)
    : null;

  return (
    <section className="card space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-1.5 text-sm font-semibold" style={{ color: "var(--text)" }}>
            <Database size={14} />
            {t("meta.processing_title")}
          </h3>
          <p className="mt-1 text-[11px]" style={{ color: "var(--text-muted)" }}>
            {generated
              ? t("meta.processing_generated", { date: generated })
              : t("meta.processing_no_date")}
          </p>
        </div>
        {onRefresh && (
          <button
            type="button"
            className="btn-ghost h-8 text-[11px]"
            onClick={onRefresh}
            disabled={isFetching}
          >
            <RefreshCw size={12} className={isFetching ? "mr-1 animate-spin" : "mr-1"} />
            {t("dashboard.refresh")}
          </button>
        )}
      </div>

      {transition && (
        <div
          className="flex items-start gap-2 rounded-lg border px-3 py-2 text-[11px]"
          style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}
        >
          <Clock size={13} className="mt-0.5 shrink-0" />
          <span>
            {t("meta.next_transition", {
              code: transition.code,
              date: formatDateTime(transition.at, i18n.language),
            })}
          </span>
        </div>
      )}

      <ul className="space-y-2">
        {overview.sources.map((view) => {
          const source = view.provenance;
          const state = stateOf(source);
          const tournaments = source.sample?.tournaments ?? source.tournaments;
          const teams = source.sample?.teams ?? source.teams;
          const games = source.sample?.games;
          const fetched = source.fetched_at
            ? formatDateTime(source.fetched_at, i18n.language)
            : null;
          return (
            <li
              key={source.source}
              className="rounded-lg border px-3 py-2"
              style={{ borderColor: "var(--border)" }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: "var(--text)" }}>
                  {state === "ok" ? <CheckCircle2 size={13} style={{ color: STATE_COLOR.ok }} /> : <AlertTriangle size={13} style={{ color: STATE_COLOR[state] }} />}
                  {t(`sources.name_${source.source}`)}
                  <span className="text-[9px] font-normal uppercase" style={{ color: "var(--text-dim)" }}>
                    {source.role ?? t("meta.role_unknown")}
                  </span>
                </span>
                <span className="text-[10px] font-semibold" style={{ color: STATE_COLOR[state] }}>
                  {t(`meta.state_${state}`)}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[10px]" style={{ color: "var(--text-muted)" }}>
                {source.declared_regulation && <span>{source.declared_regulation}</span>}
                {tournaments > 0 && <span>{t("sources.tournaments", { count: tournaments })}</span>}
                {teams > 0 && <span>{t("sources.teams", { count: teams })}</span>}
                {games != null && games > 0 && <span>{t("meta.games", { count: games })}</span>}
                {fetched && <span>{t("meta.fetched_at", { date: fetched })}</span>}
                {source.from_date && source.to_date && (
                  <span>{source.from_date} → {source.to_date}</span>
                )}
              </div>
              {source.warnings.length > 0 && (
                <ul className="mt-1 space-y-0.5 text-[10px]" style={{ color: "var(--warning)" }}>
                  {source.warnings.slice(0, 3).map((warning) => (
                    <li key={warning}>• {warning}</li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
