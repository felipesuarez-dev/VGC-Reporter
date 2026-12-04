import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { CalendarClock, ChevronRight, ShieldCheck } from "lucide-react";
import { useRegulationCatalog } from "../../hooks/useRegulationCatalog";
import { RegulationsModal } from "../learn/RegulationsModal";
import { formatDate } from "../../lib/formatDate";
import type { RegulationInfo } from "../../lib/types";

interface Props {
  current?: RegulationInfo | null;
}

/**
 * The announced set, with its countdown and roster status. It disappears when
 * there is no upcoming regulation or when the shown one is already upcoming.
 *
 * Everything is derived from the live catalog: code, dates, roster status and
 * announced species. The only local clock is the minute tick used to keep the
 * countdown honest while the app stays open.
 */
export function UpcomingRegulationCard({ current }: Props) {
  const { t, i18n } = useTranslation();
  const { regulations } = useRegulationCatalog();
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(id);
  }, []);

  const upcoming = useMemo(
    () =>
      regulations
        .filter(
          (info) =>
            new Date(info.start_at).getTime() > now &&
            info.id !== current?.id,
        )
        .sort((a, b) => a.start_at.localeCompare(b.start_at))[0] ?? null,
    [regulations, current?.id, now],
  );
  if (!upcoming) return null;

  const starts = new Date(upcoming.start_at).getTime();
  const remaining = Math.max(0, starts - now);
  const countdown = {
    days: Math.floor(remaining / 86_400_000),
    hours: Math.floor((remaining % 86_400_000) / 3_600_000),
    minutes: Math.floor((remaining % 3_600_000) / 60_000),
    seconds: Math.floor((remaining % 60_000) / 1_000),
  };
  // The headline uses the same floored units as the timer next to it. Using
  // `ceil` here made a 2 d 14 h wait read "3 days" beside a 02-day counter.
  const countdownLabel =
    countdown.days > 0
      ? t("regulations.upcoming_countdown", { count: countdown.days })
      : countdown.hours > 0
        ? t("regulations.upcoming_countdown_hours", {
            count: countdown.hours,
          })
        : t("regulations.upcoming_countdown_minutes", {
            count: Math.max(1, countdown.minutes),
          });
  const provisional = upcoming.roster_status === "provisional";
  const rosterLabel =
    upcoming.roster_status === "official"
      ? t("regulations.roster_official")
      : provisional
        ? t("regulations.roster_provisional")
        : t("regulations.roster_missing");
  const accent = provisional ? "var(--warning)" : "var(--accent)";
  const species = upcoming.new_species.slice(0, 5);
  const extraSpecies = Math.max(0, upcoming.new_species.length - species.length);
  const units = [
    { value: countdown.days, label: t("regulations.days_label") },
    { value: countdown.hours, label: t("regulations.hours_label") },
    { value: countdown.minutes, label: t("regulations.minutes_label") },
    { value: countdown.seconds, label: t("regulations.seconds_label") },
  ];

  return (
    <>
      <section
        className="relative overflow-hidden rounded-xl border p-4 shadow-sm"
        data-upcoming-regulation={upcoming.id}
        style={{
          borderColor: `color-mix(in srgb, ${accent} 26%, var(--border))`,
          backgroundColor: "var(--bg-elev)",
          backgroundImage: `linear-gradient(115deg, color-mix(in srgb, ${accent} 7%, transparent), transparent 46%)`,
        }}
      >
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 left-0 w-[3px]"
          style={{ backgroundColor: accent }}
        />

        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex items-start gap-2.5">
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
                style={{
                  backgroundColor: `color-mix(in srgb, ${accent} 12%, transparent)`,
                  color: accent,
                }}
              >
                <CalendarClock size={16} />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <h3
                    className="text-sm font-semibold"
                    style={{ color: "var(--text)" }}
                  >
                    {t("regulations.upcoming_title", { code: upcoming.code })}
                  </h3>
                  <span
                    className="rounded-full border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide"
                    style={{
                      borderColor: `color-mix(in srgb, ${accent} 40%, transparent)`,
                      color: accent,
                      backgroundColor: `color-mix(in srgb, ${accent} 8%, transparent)`,
                    }}
                  >
                    {rosterLabel}
                  </span>
                </div>
                <p
                  className="mt-0.5 text-[11px]"
                  style={{ color: "var(--text-muted)" }}
                >
                  {countdownLabel}
                  <span style={{ color: "var(--text-dim)" }}> · </span>
                  {formatDate(upcoming.start_at.slice(0, 10), i18n.language)}
                  <span style={{ color: "var(--text-dim)" }}> · </span>
                  <span className="inline-flex items-center gap-1">
                    <ShieldCheck size={10} />
                    {upcoming.origin === "official"
                      ? t("feed.official")
                      : t("regulations.source_validated")}
                  </span>
                </p>
              </div>
            </div>

            {species.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-1 pl-[2.9rem]">
                <span
                  className="mr-0.5 text-[9px] font-semibold uppercase tracking-wide"
                  style={{ color: "var(--text-dim)" }}
                >
                  {t("regulations.new_species_title")}
                </span>
                {species.map((name) => (
                  <span
                    key={name}
                    className="rounded-full border px-1.5 py-0.5 text-[9px]"
                    style={{
                      borderColor: "var(--border)",
                      color: "var(--text-muted)",
                      backgroundColor: "var(--bg-elev-strong)",
                    }}
                  >
                    {name}
                  </span>
                ))}
                {extraSpecies > 0 && (
                  <span className="text-[9px]" style={{ color: "var(--text-dim)" }}>
                    +{extraSpecies}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex shrink-0 flex-col items-end gap-2">
            <div
              className="flex items-stretch gap-1"
              role="timer"
              aria-label={units
                .map((unit) => `${unit.value} ${unit.label}`)
                .join(", ")}
            >
              {units.map((unit) => (
                <div
                  key={unit.label}
                  className="min-w-[34px] rounded-md border px-1.5 py-1 text-center"
                  style={{
                    borderColor: `color-mix(in srgb, ${accent} 22%, var(--border))`,
                    backgroundColor: `color-mix(in srgb, ${accent} 6%, var(--bg-elev-strong))`,
                  }}
                >
                  <div
                    className="text-[15px] font-black leading-none tabular-nums"
                    style={{ color: accent }}
                  >
                    {String(unit.value).padStart(2, "0")}
                  </div>
                  <div
                    className="mt-0.5 text-[7px] font-semibold uppercase tracking-[0.1em]"
                    style={{ color: "var(--text-dim)" }}
                  >
                    {unit.label}
                  </div>
                </div>
              ))}
            </div>
            <button
              type="button"
              className="btn-ghost h-8 text-[11px]"
              onClick={() => setOpen(true)}
            >
              {t("regulations.view")}
              <ChevronRight size={12} className="ml-1" />
            </button>
          </div>
        </div>
      </section>
      <RegulationsModal
        open={open}
        onClose={() => setOpen(false)}
        initialId={upcoming.id}
      />
    </>
  );
}
