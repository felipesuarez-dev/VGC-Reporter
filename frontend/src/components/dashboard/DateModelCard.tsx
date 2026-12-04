import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ipc } from "../../lib/ipc";
import { queryKeys } from "../../lib/queryKeys";
import { buildDateModel, type DateModelRow } from "../../lib/dateModel";
import { useUiStore } from "../../stores/uiStore";
import type { RegulationInfo } from "../../lib/types";

interface Props {
  info: RegulationInfo;
  /**
   * Real analyzed-data range from the meta snapshot. `undefined` means the
   * card fetches the snapshot itself (same query the Regulation view uses);
   * `null` means "no data".
   */
  dataRange?: { from: string | null; to: string | null } | null;
  variant?: "full" | "compact";
}

/**
 * The three labeled ranges that keep regulation, season and analyzed data
 * apart: regulation and season are official instants shown in the user's
 * timezone; data are real UTC calendar days, clamped to today, with the raw
 * UTC range in the row tooltip. The query window is never shown as data.
 */
export function DateModelCard({ info, dataRange, variant = "full" }: Props) {
  const { t, i18n } = useTranslation();
  const timeZone = useUiStore((s) => s.timeZone);
  const meta = useQuery({
    queryKey: queryKeys.meta(info.id),
    queryFn: () => ipc.getMetaStats(info.id),
    staleTime: 5 * 60 * 1000,
    enabled: dataRange === undefined,
  });
  const resolved =
    dataRange === undefined
      ? meta.data
        ? { from: meta.data.from_date, to: meta.data.to_date }
        : null
      : dataRange;
  const model = buildDateModel({
    info,
    dataRange: resolved,
    timeZone,
    locale: i18n.language,
  });
  const compact = variant === "compact";
  const season =
    info.active_season ?? info.seasons[info.seasons.length - 1] ?? null;
  const dataTitle = model.data
    ? `${model.data.from} — ${model.data.to} (UTC) · ${t("dates.utc_note")}`
    : t("dates.utc_note");

  const rowClass = `flex flex-wrap items-baseline gap-x-1.5 ${
    compact ? "text-[9px]" : "text-[10px]"
  }`;
  const labelClass = "shrink-0 font-semibold uppercase tracking-wide";

  const range = (row: DateModelRow) => (
    <>
      <span>{row.fromLabel}</span>
      <span aria-hidden>→</span>
      <span>{row.toLabel || t("feed.ongoing")}</span>
    </>
  );

  return (
    <div
      data-date-model={variant}
      className={compact ? "space-y-0.5" : "space-y-1"}
    >
      <p
        className={rowClass}
        style={{ color: "var(--text-dim)" }}
        title={`${model.regulation.from ?? ""} → ${model.regulation.to ?? t("feed.ongoing")}`}
      >
        <span className={labelClass} style={{ color: "var(--text-muted)" }}>
          {t("dates.regulation")}
        </span>
        {range(model.regulation)}
      </p>
      <p
        className={rowClass}
        style={{ color: "var(--text-dim)" }}
        title={
          model.season
            ? `${model.season.from ?? ""} → ${model.season.to ?? t("feed.ongoing")}`
            : undefined
        }
      >
        <span className={labelClass} style={{ color: "var(--text-muted)" }}>
          {t("dates.season")}
        </span>
        {model.season ? (
          <>
            {season && <span>{season.name}:</span>}
            {range(model.season)}
          </>
        ) : (
          <span>{t("feed.no_season")}</span>
        )}
      </p>
      <p className={rowClass} style={{ color: "var(--text-dim)" }} title={dataTitle}>
        <span className={labelClass} style={{ color: "var(--text-muted)" }}>
          {t("dates.data")}
        </span>
        {model.data ? (
          <span style={{ color: "var(--text-muted)" }}>{range(model.data)}</span>
        ) : (
          <span>{t("dates.none")}</span>
        )}
      </p>
      {!compact && (
        <p className="text-[9px]" style={{ color: "var(--text-dim)" }}>
          {t("dates.utc_note")}
        </p>
      )}
    </div>
  );
}
