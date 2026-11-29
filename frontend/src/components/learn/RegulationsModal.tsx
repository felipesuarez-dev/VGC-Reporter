import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { BookOpen, CalendarDays, ShieldCheck } from "lucide-react";
import { ModalShell } from "../ui/ModalShell";
import { DateModelCard } from "../dashboard/DateModelCard";
import { useRegulationCatalog } from "../../hooks/useRegulationCatalog";
import { formatDate } from "../../lib/formatDate";
import { regulationStatusAt } from "../../lib/regulations";
import type { RegulationInfo } from "../../lib/types";

interface Props {
  open: boolean;
  onClose: () => void;
  initialId?: string | null;
}

export function RegulationsModal({ open, onClose, initialId }: Props) {
  const { t, i18n } = useTranslation();
  const { regulations, active } = useRegulationCatalog();
  const [selected, setSelected] = useState<string | null>(initialId ?? null);
  const info = useMemo(
    () =>
      regulations.find((entry) => entry.id === selected) ??
      regulations.find((entry) => entry.id === active?.id) ??
      regulations[0] ??
      null,
    [regulations, selected, active],
  );

  useEffect(() => {
    if (!open) return;
    setSelected(initialId ?? active?.id ?? null);
  }, [open, initialId, active?.id]);

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title={t("learn.regulations_title")}
      icon={<BookOpen size={15} />}
      maxWidth="max-w-3xl"
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[12rem_minmax(0,1fr)]">
        <aside className="space-y-1">
          {regulations.map((entry) => {
            const status = regulationStatusAt(entry);
            return (
              <button
                key={entry.id}
                type="button"
                onClick={() => setSelected(entry.id)}
                className="w-full rounded-md px-2 py-1.5 text-left text-[11px]"
                style={{
                  backgroundColor:
                    info?.id === entry.id ? "var(--accent-soft)" : "transparent",
                  color:
                    info?.id === entry.id ? "var(--accent)" : "var(--text)",
                }}
              >
                <span className="block font-semibold">
                  {entry.code}
                  {status === "active" ? " · " : ""}
                  {status === "active" ? t("regulations.active") : ""}
                </span>
                <span className="block text-[9px]" style={{ color: "var(--text-dim)" }}>
                  {status === "upcoming"
                    ? t("regulations.coming_soon")
                    : status === "archived"
                      ? t("regulations.archived")
                      : entry.origin}
                </span>
              </button>
            );
          })}
        </aside>
        <div className="min-w-0 space-y-3">
          {info ? <RegulationDetails info={info} language={i18n.language} t={t} /> : (
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              {t("regulations.calendar_pending")}
            </p>
          )}
        </div>
      </div>
    </ModalShell>
  );
}

function RegulationDetails({
  info,
  language,
  t,
}: {
  info: RegulationInfo;
  language: string;
  t: ReturnType<typeof useTranslation>["t"];
}) {
  const status = regulationStatusAt(info);
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-lg font-bold" style={{ color: "var(--text)" }}>
          {info.label}
        </h3>
        <span
          className="rounded-full border px-2 py-0.5 text-[10px]"
          style={{
            borderColor: status === "active" ? "var(--accent)" : "var(--border)",
            color: status === "active" ? "var(--accent)" : "var(--text-muted)",
          }}
        >
          {status === "active"
            ? t("regulations.active")
            : status === "upcoming"
              ? t("regulations.coming_soon")
              : t("regulations.archived")}
        </span>
        {info.roster_status && (
          <span className="text-[10px]" style={{ color: "var(--text-muted)" }}>
            {t(`regulations.roster_${info.roster_status}`)}
          </span>
        )}
      </div>
      <p className="flex flex-wrap items-center gap-1 text-[11px]" style={{ color: "var(--text-muted)" }}>
        <CalendarDays size={12} />
        {formatDate(info.start_at.slice(0, 10), language)}
        {info.end_at ? ` → ${formatDate(info.end_at.slice(0, 10), language)}` : ""}
      </p>
      <DateModelCard info={info} variant="compact" />
      <div className="grid grid-cols-2 gap-2 text-[11px]">
        <Fact label={t("regulations.eligible_count", { count: info.eligible_count })} />
        <Fact label={t("regulations.confidence_label", { level: info.confidence })} />
      </div>
      {info.new_species.length > 0 && (
        <ListBlock title={t("regulations.new_species_title")} items={info.new_species} />
      )}
      {info.new_megas.length > 0 && (
        <ListBlock title={t("regulations.new_megas", { count: info.new_megas.length })} items={info.new_megas} />
      )}
      {info.warnings.length > 0 && (
        <div className="rounded-lg border px-2.5 py-2 text-[10px]" style={{ borderColor: "var(--warning)", color: "var(--warning)" }}>
          {info.warnings.map((warning, index) => (
            <div key={index}>• {warning.kind.replaceAll("_", " ")}</div>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-1">
        {info.sources.map((source) => (
          <span
            key={source.source}
            className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9px]"
            style={{
              borderColor: source.verified ? "var(--accent)" : "var(--border)",
              color: source.verified ? "var(--accent)" : "var(--text-dim)",
            }}
            title={source.detail ?? undefined}
          >
            <ShieldCheck size={9} />
            {t(`sources.name_${source.source}`)}
          </span>
        ))}
      </div>
    </>
  );
}

function Fact({ label }: { label: string }) {
  return (
    <div className="rounded-md border px-2 py-1" style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}>
      {label}
    </div>
  );
}

function ListBlock({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <h4 className="text-[11px] font-semibold" style={{ color: "var(--text)" }}>
        {title}
      </h4>
      <div className="mt-1 flex flex-wrap gap-1">
        {items.slice(0, 30).map((item) => (
          <span
            key={item}
            className="rounded-full border px-2 py-0.5 text-[9px]"
            style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}
          >
            {item}
          </span>
        ))}
        {items.length > 30 && (
          <span className="text-[9px]" style={{ color: "var(--text-dim)" }}>
            +{items.length - 30}
          </span>
        )}
      </div>
    </div>
  );
}
