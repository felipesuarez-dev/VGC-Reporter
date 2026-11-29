import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { CalendarClock, ChevronRight } from "lucide-react";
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
 */
export function UpcomingRegulationCard({ current }: Props) {
  const { t, i18n } = useTranslation();
  const { regulations } = useRegulationCatalog();
  const [open, setOpen] = useState(false);
  const upcoming = useMemo(
    () =>
      regulations
        .filter(
          (info) =>
            new Date(info.start_at).getTime() > Date.now() &&
            info.id !== current?.id,
        )
        .sort((a, b) => a.start_at.localeCompare(b.start_at))[0] ?? null,
    [regulations, current?.id],
  );
  if (!upcoming) return null;
  const starts = new Date(upcoming.start_at).getTime();
  const days = Math.max(0, Math.ceil((starts - Date.now()) / 86_400_000));
  const provisional = upcoming.roster_status === "provisional";

  return (
    <>
      <section
        className="card flex flex-wrap items-center justify-between gap-3 border"
        style={{
          borderColor: provisional ? "var(--warning)" : "var(--border)",
          backgroundColor: "var(--bg-elev)",
        }}
      >
        <div className="flex min-w-0 items-start gap-2">
          <span
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
            style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
          >
            <CalendarClock size={15} />
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold" style={{ color: "var(--text)" }}>
              {t("regulations.upcoming_title", { code: upcoming.code })}
            </h3>
            <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
              {t("regulations.upcoming_countdown", { days })}
              {" · "}
              {formatDate(upcoming.start_at.slice(0, 10), i18n.language)}
              {provisional ? ` · ${t("regulations.roster_provisional")}` : ""}
            </p>
            {upcoming.new_species.length > 0 && (
              <p className="mt-0.5 truncate text-[10px]" style={{ color: "var(--text-dim)" }}>
                {t("regulations.new_species_title")}: {upcoming.new_species.slice(0, 6).join(", ")}
              </p>
            )}
          </div>
        </div>
        <button
          type="button"
          className="btn-ghost h-8 text-[11px]"
          onClick={() => setOpen(true)}
        >
          {t("regulations.view")}
          <ChevronRight size={12} className="ml-1" />
        </button>
      </section>
      <RegulationsModal
        open={open}
        onClose={() => setOpen(false)}
        initialId={upcoming.id}
      />
    </>
  );
}
