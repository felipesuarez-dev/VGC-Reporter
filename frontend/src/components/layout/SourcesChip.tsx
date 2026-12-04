import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { openExternal as requestExternalOpen } from "../../lib/openExternal";
import { formatDate } from "../../lib/formatDate";
import type { SourceId, SourceProvenance } from "../../lib/types";

const SOURCE_URLS: Record<SourceId, string> = {
  infovgc: "https://infovgc.com/meta",
  labmaus: "https://labmaus.net/",
  limitless: "https://play.limitlesstcg.com/tournaments?game=VGC",
  champteams: "https://champteams.gg/",
  smogon: "https://www.smogon.com/stats/",
  metavgc: "https://metavgc.com/cores",
  pokeos: "https://www.pokeos.com/champions/battle-data",
};

const LEGACY_SOURCES: { label: string; url: string }[] = [
  { label: "Labmaus", url: "https://labmaus.net/" },
  { label: "Limitless", url: "https://play.limitlesstcg.com/tournaments?game=VGC" },
  { label: "Pikalytics", url: "https://www.pikalytics.com/" },
];

export interface SourcesChipProps {
  tournamentsUsed: number;
  teamsAnalyzed?: number;
  fromDate?: string | null;
  toDate?: string | null;
  prefix?: ReactNode;
  /** Adds the official Championship Series source (Top Equipos). */
  includeOfficial?: boolean;
  /**
   * Real provenance from the snapshot. When present the chip lists exactly the
   * sources behind the numbers instead of a hardcoded list.
   */
  sources?: SourceProvenance[];
}

export function SourcesChip({
  tournamentsUsed,
  teamsAnalyzed,
  fromDate,
  toDate,
  prefix,
  includeOfficial = false,
  sources,
}: SourcesChipProps) {
  const { t, i18n } = useTranslation();

  const contributing = (sources ?? []).filter(
    (s) => s.available !== false && (s.weight > 0 || !s.matches_active_format),
  );
  const links =
    sources && sources.length > 0
      ? contributing.map((s) => ({
          label: t(`sources.name_${s.source}`),
          url: SOURCE_URLS[s.source],
          stale: !s.matches_active_format,
        }))
      : LEGACY_SOURCES.map((s) => ({ ...s, stale: false }));

  if (includeOfficial) {
    links.push({
      label: t("top_teams.provider_official"),
      url: "https://championships.pokemon.com/en-us/",
      stale: false,
    });
  }

  return (
    <span
      className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 rounded-full border px-2.5 py-1 text-xs"
      style={{
        borderColor: "var(--border)",
        backgroundColor: "var(--bg-elev)",
        color: "var(--text-muted)",
      }}
    >
      {prefix && (
        <>
          <span style={{ color: "var(--text)" }}>{prefix}</span>
          <span style={{ color: "var(--text-dim)" }}>•</span>
        </>
      )}
      <span>{t("dashboard.meta_tooltip_count", { count: tournamentsUsed })}</span>
      {teamsAnalyzed != null && teamsAnalyzed > 0 && (
        <>
          <span style={{ color: "var(--text-dim)" }}>•</span>
          <span>{t("dashboard.meta_tooltip_teams", { count: teamsAnalyzed })}</span>
        </>
      )}
      {fromDate && toDate ? (
        <>
          <span style={{ color: "var(--text-dim)" }}>•</span>
          <span>
            {t("dashboard.meta_tooltip_range", {
              from: formatDate(fromDate, i18n.language),
              to: formatDate(toDate, i18n.language),
            })}
          </span>
        </>
      ) : null}
      {links.length > 0 && (
        <>
          <span style={{ color: "var(--text-dim)" }}>|</span>
          <span>{t("dashboard.sources_label")}:</span>
          {links.map((s, i) => (
            <span key={s.label} className="inline-flex items-center gap-1">
              {i > 0 && <span style={{ color: "var(--text-dim)" }}>/</span>}
              <button
                type="button"
                onClick={() => void requestExternalOpen(s.url)}
                className="hover:underline"
                style={{ color: s.stale ? "var(--warning)" : "var(--text-muted)" }}
                title={s.stale ? t("sources.other_regulation") : undefined}
              >
                {s.label}
                {s.stale ? " ?" : ""}
              </button>
            </span>
          ))}
        </>
      )}
    </span>
  );
}
