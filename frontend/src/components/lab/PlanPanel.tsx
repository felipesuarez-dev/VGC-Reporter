import { Swords } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useLocalize } from "../../hooks/useTranslations";
import type { TeamPlan } from "../../lib/competitive/plan";
import { showdownSpriteFor } from "../../lib/spriteUrl";
import type { TeamMember } from "../../lib/types";
import { PokemonSprite } from "../pokemon/PokemonSprite";

/** Bring-4 with the two leads highlighted; used for our plan and the rival's. */
export function PlanPanel({
  title,
  note,
  plan,
  members,
  showReasons = false,
}: {
  title: string;
  note: string;
  plan: TeamPlan;
  members: readonly TeamMember[];
  /** Only our plan has named reasons; the rival estimate does not. */
  showReasons?: boolean;
}) {
  const { t } = useTranslation();
  const localize = useLocalize();
  return (
    <section className="card space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold" style={{ color: "var(--text)" }}>
          <Swords size={14} />
          {title}
        </h2>
        <span className="text-[10px]" style={{ color: "var(--text-dim)" }}>
          {note}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {plan.picks.map((species) => {
          const member = members.find((m) => m.species === species);
          const lead = plan.leads.includes(species);
          const item = localize("item", member?.item) || "—";
          return (
            <div
              key={species}
              className="flex items-start gap-2 rounded-lg border px-2 py-1.5"
              style={{
                borderColor: lead ? "var(--accent)" : "var(--border)",
                backgroundColor: lead ? "var(--accent-soft)" : "var(--bg-elev)",
              }}
            >
              <PokemonSprite url={showdownSpriteFor(species)} name={species} size={28} />
              <span className="min-w-0">
                <span className="block truncate text-xs font-medium" style={{ color: "var(--text)" }}>
                  {species}
                </span>
                <span
                  className="block truncate text-[9px]"
                  style={{ color: lead ? "var(--accent)" : "var(--text-dim)" }}
                >
                  {lead ? `${t("lab.lead")} · ${item}` : item}
                </span>
                {showReasons && plan.reasons?.[species] && (
                  <PlanReason beats={plan.reasons[species].beats} threats={plan.reasons[species].threats} />
                )}
              </span>
            </div>
          );
        })}
      </div>
      {plan.reserves.length > 0 && (
        <p className="text-[10px]" style={{ color: "var(--text-dim)" }}>
          {t("lab.reserves", { species: plan.reserves.join(", ") })}
        </p>
      )}
    </section>
  );
}

/** "Gana a X · Cuidado con Y" under each pick, from the matrix. */
function PlanReason({ beats, threats }: { beats: string[]; threats: string[] }) {
  const { t } = useTranslation();
  if (beats.length === 0 && threats.length === 0) return null;
  return (
    <span className="mt-0.5 block text-[9px] leading-tight" data-testid="plan-reason">
      {beats.length > 0 && (
        <span className="block" style={{ color: "var(--success)" }}>
          {t("lab.reason_beats", { species: beats.slice(0, 3).join(", ") })}
        </span>
      )}
      {threats.length > 0 && (
        <span className="block" style={{ color: "var(--danger)" }}>
          {t("lab.reason_threats", { species: threats.slice(0, 3).join(", ") })}
        </span>
      )}
    </span>
  );
}
