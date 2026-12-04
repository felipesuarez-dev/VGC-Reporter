import { BadgeCheck } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { RegulationInfo } from "../../lib/types";
import { DateModelCard } from "./DateModelCard";
import { UpcomingRegulationCard } from "./UpcomingRegulationCard";

interface Props {
  info: RegulationInfo;
  /**
   * Real analyzed-data range. When omitted, the DateModelCard reads it from
   * the meta snapshot itself, so existing callers keep working unchanged.
   */
  dataRange?: { from: string | null; to: string | null } | null;
}

/**
 * Regulation summary that opens the Feed. It is a normal draggable panel so
 * the user can move or collapse it like the broadcast, events and news.
 *
 * Official instants are shown in the user's timezone. The date model below
 * separates the three ranges: regulation (local), season (local) and the
 * real analyzed data (UTC days, never future). The season end is never
 * presented as a data date.
 */
export function FeedSummaryCard({ info, dataRange }: Props) {
  const { t } = useTranslation();
  const sourceValidated = info.warnings.find(
    (warning) => warning.kind === "source_validated",
  );

  return (
    <section className="card card-hero">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-bold" style={{ color: "var(--text)" }}>
              {t("regulations.set_label", { code: info.code })}
            </h2>
            <span
              className="flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px]"
              style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}
            >
              <BadgeCheck size={11} />
              {info.origin === "official"
                ? t("feed.official")
                : t("regulations.source_validated")}
            </span>
          </div>
        </div>
      </div>

      <div className="mt-2">
        <DateModelCard info={info} dataRange={dataRange} variant="full" />
      </div>
      <div className="mt-2">
        <UpcomingRegulationCard current={info} />
      </div>

      {sourceValidated && sourceValidated.kind === "source_validated" && (
        <p
          className="mt-2 rounded-lg border px-3 py-2 text-[11px]"
          style={{
            borderColor: "var(--warning)",
            color: "var(--warning)",
            backgroundColor: "color-mix(in srgb, var(--warning) 8%, transparent)",
          }}
        >
          {t("regulations.source_validated_banner", {
            teams: sourceValidated.teams,
            count: sourceValidated.source_count,
          })}
        </p>
      )}
    </section>
  );
}
