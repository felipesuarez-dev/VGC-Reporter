import { useTranslation } from "react-i18next";
import { parseCoachUsage } from "../../lib/coachUsage";

export function CoachUsageBars({
  raw,
  compact = false,
}: {
  raw: string | null | undefined;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const periods = parseCoachUsage(raw);
  if (periods.length === 0) return null;

  return (
    <div className={compact ? "grid gap-1.5 sm:grid-cols-3" : "grid gap-2 sm:grid-cols-3"}>
      {periods.map((period) => {
        const percent = period.percent ?? 0;
        const tone =
          period.percent == null
            ? "var(--text-dim)"
            : percent >= 85
              ? "var(--danger)"
              : percent >= 60
                ? "var(--warning)"
                : "var(--accent)";
        const resetLabel = period.resetAt
          ? `${new Intl.DateTimeFormat(undefined, {
              month: "short",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit",
              hour12: false,
            }).format(new Date(period.resetAt))} ${t("coach.hours_suffix")}`
          : null;
        return (
          <div
            key={period.key}
            className="rounded-lg border px-2.5 py-2"
            style={{ borderColor: "var(--border)", backgroundColor: "var(--bg-elev)" }}
          >
            <div className="flex items-baseline justify-between gap-2">
              <span
                className="text-[8.5px] font-semibold uppercase tracking-[0.12em]"
                style={{ color: "var(--text-dim)" }}
              >
                {t(period.labelKey)}
              </span>
              <span
                className="text-[11px] font-bold tabular-nums"
                style={{ color: tone }}
              >
                {period.percent == null ? "—" : `${Math.round(period.percent)}%`}
              </span>
            </div>
            <div
              className="mt-1.5 h-1.5 overflow-hidden rounded-full"
              style={{ backgroundColor: "var(--bg-elev-strong)" }}
            >
              <div
                className="h-full rounded-full transition-[width] duration-500"
                style={{
                  width: `${period.percent ?? 0}%`,
                  backgroundColor: tone,
                }}
              />
            </div>
            {resetLabel && (
              <div
                className="mt-1 truncate text-[8.5px]"
                style={{ color: "var(--text-dim)" }}
                title={resetLabel}
              >
                {resetLabel}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
