import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { AlertTriangle, CheckCircle2, Gauge, Shield, Sparkles, Target } from "lucide-react";
import { ipc } from "../../lib/ipc";
import { queryKeys } from "../../lib/queryKeys";
import { canonicalSpeciesId, type Pokemon, type PokemonType, type Team, type Violation } from "../../lib/types";
import { formatViolation } from "../../lib/labels";
import { defensiveMultiplier } from "../../lib/typeChart";
import { auditTeam, roleLabel } from "../../lib/competitive/audit";
import { analyzeTeamCoverage } from "../../lib/competitive/coverage";
import { finalStat } from "../../lib/competitive/stats";
import { selectPlan } from "../../lib/competitive/plan";
import { showdownSpriteFor } from "../../lib/spriteUrl";
import { PokemonSprite } from "../pokemon/PokemonSprite";

interface Props {
  team: Team;
  pokedex: Pokemon[];
}

const TYPE_ORDER: PokemonType[] = [
  "Normal", "Fire", "Water", "Electric", "Grass", "Ice", "Fighting",
  "Poison", "Ground", "Flying", "Psychic", "Bug", "Rock", "Ghost",
  "Dragon", "Dark", "Steel", "Fairy",
];

export function TeamAuditPanel({ team, pokedex }: Props) {
  const { t } = useTranslation();
  const members = team.members.filter((m) => m.species.trim());
  const audit = useMemo(() => auditTeam(members), [members]);
  const coverage = useMemo(
    () => analyzeTeamCoverage(members, pokedex),
    [members, pokedex],
  );
  const present = audit.roles.filter((role) => role.members.length > 0);
  return (
    <div className="space-y-3">
      <section className="card space-y-2">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold" style={{ color: "var(--text)" }}>
          <Sparkles size={14} />
          {t("team_analysis.roles")}
        </h2>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {audit.roles.map((role) => {
            const ok = role.members.length > 0;
            return (
              <div
                key={role.role}
                className="flex items-start gap-2 rounded-lg border px-2 py-1.5"
                style={{
                  borderColor: ok ? "var(--border)" : "var(--warning)",
                  backgroundColor: "var(--bg-elev)",
                }}
              >
                {ok ? (
                  <CheckCircle2 size={13} className="mt-0.5 shrink-0" style={{ color: "var(--success, #22c55e)" }} />
                ) : (
                  <AlertTriangle size={13} className="mt-0.5 shrink-0" style={{ color: "var(--warning)" }} />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-medium" style={{ color: "var(--text)" }}>
                    {roleLabel(role.role)}
                  </div>
                  <div className="truncate text-[10px]" style={{ color: "var(--text-dim)" }}>
                    {ok ? role.members.join(", ") : t("team_analysis.missing")}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        <p className="text-[10px]" style={{ color: "var(--text-dim)" }}>
          {t("team_analysis.roles_hint", { present: present.length, total: audit.roles.length })}
        </p>
      </section>

      <section className="card space-y-2">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold" style={{ color: "var(--text)" }}>
          <Shield size={14} />
          {t("team_analysis.shared_weaknesses")}
        </h2>
        {coverage.sharedWeaknesses.length === 0 ? (
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            {t("team_analysis.no_shared_weaknesses")}
          </p>
        ) : (
          <div className="flex flex-wrap gap-1">
            {coverage.sharedWeaknesses.map((type) => (
              <span
                key={type}
                className="rounded-full border px-2 py-0.5 text-[10px]"
                style={{ borderColor: "var(--warning)", color: "var(--warning)" }}
              >
                {type} ×{coverage.weak[type]}
              </span>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export function TeamCoveragePanel({ team, pokedex }: Props) {
  const { t } = useTranslation();
  const members = team.members.filter((m) => m.species.trim());
  const coverage = useMemo(
    () => analyzeTeamCoverage(members, pokedex),
    [members, pokedex],
  );
  return (
    <div className="space-y-3">
      <section className="card space-y-2">
        <h2 className="text-sm font-semibold" style={{ color: "var(--text)" }}>
          {t("team_analysis.coverage_title")}
        </h2>
        <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
          {t("team_analysis.coverage_hint")}
        </p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[36rem] text-left text-[10px]">
            <thead>
              <tr style={{ color: "var(--text-dim)" }}>
                <th className="px-1 py-1 font-medium">{t("team_analysis.type")}</th>
                {members.map((member) => (
                  <th key={member.species} className="px-1 py-1 text-center font-medium">
                    <span className="flex flex-col items-center gap-0.5">
                      <PokemonSprite url={showdownSpriteFor(member.species)} name={member.species} size={22} />
                      <span className="max-w-[5rem] truncate">{member.species}</span>
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {TYPE_ORDER.map((type) => (
                <tr key={type} className="border-t" style={{ borderColor: "var(--border)" }}>
                  <td className="px-1 py-1" style={{ color: "var(--text)" }}>{type}</td>
                  {members.map((member) => {
                    const mon = pokedex.find(
                      (p) => p.id === member.species || p.name === member.species,
                    );
                    const mult = mon ? defensiveMultiplierFor(mon.types, type) : 1;
                    return (
                      <td
                        key={member.species}
                        className="px-1 py-1 text-center tabular-nums"
                        style={{
                          color:
                            mult > 1
                              ? "var(--danger, #ef4444)"
                              : mult < 1
                                ? "var(--success, #22c55e)"
                                : "var(--text-dim)",
                        }}
                      >
                        {mult > 1 ? `×${mult}` : mult < 1 ? `÷${1 / mult}` : "—"}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="card grid grid-cols-1 gap-3 md:grid-cols-2">
        <div>
          <h3 className="text-xs font-semibold" style={{ color: "var(--text)" }}>
            {t("team_analysis.offensive_gaps")}
          </h3>
          <p className="mt-1 flex flex-wrap gap-1">
            {coverage.offensiveGaps.map((type) => (
              <span key={type} className="rounded-full border px-2 py-0.5 text-[10px]" style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}>
                {type}
              </span>
            ))}
          </p>
        </div>
        <div>
          <h3 className="text-xs font-semibold" style={{ color: "var(--text)" }}>
            {t("team_analysis.unprotected")}
          </h3>
          <p className="mt-1 flex flex-wrap gap-1">
            {coverage.unprotected.map((type) => (
              <span key={type} className="rounded-full border px-2 py-0.5 text-[10px]" style={{ borderColor: "var(--warning)", color: "var(--warning)" }}>
                {type}
              </span>
            ))}
          </p>
        </div>
      </section>
    </div>
  );
}

function defensiveMultiplierFor(
  types: PokemonType[],
  attack: PokemonType,
): number {
  return defensiveMultiplier(types, attack);
}

export function TeamSpeedPanel({ team, pokedex }: Props) {
  const { t } = useTranslation();
  const { data: meta } = useQuery({
    queryKey: queryKeys.meta(team.format),
    queryFn: () => ipc.getMetaStats(team.format),
  });
  const members = team.members.filter((m) => m.species.trim());
  const top = useMemo(() => {
    if (!meta) return [];
    const byId = new Map(pokedex.map((p) => [canonicalSpeciesId(p.name), p]));
    return meta.pokemon.slice(0, 20).flatMap((entry) => {
      const mon = byId.get(canonicalSpeciesId(entry.species));
      return mon ? [{ entry, speed: finalStat("spe", mon.base_stats.spe, 32, "Timid") }] : [];
    });
  }, [meta, pokedex]);
  const fastest = top[0]?.speed ?? 0;
  return (
    <section className="card space-y-2">
      <h2 className="flex items-center gap-1.5 text-sm font-semibold" style={{ color: "var(--text)" }}>
        <Gauge size={14} />
        {t("team_analysis.speed_title")}
      </h2>
      <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
        {t("team_analysis.speed_hint", { fastest })}
      </p>
      <table className="w-full text-left text-xs">
        <thead>
          <tr style={{ color: "var(--text-dim)" }}>
            <th className="px-1 py-1 font-medium">{t("meta.pokemon")}</th>
            <th className="px-1 py-1 text-right font-medium">SP</th>
            <th className="px-1 py-1 text-right font-medium">{t("team_analysis.speed_now")}</th>
            <th className="px-1 py-1 text-right font-medium">{t("team_analysis.speed_max")}</th>
          </tr>
        </thead>
        <tbody>
          {members.map((member) => {
            const mon = pokedex.find((p) => p.id === member.species || p.name === member.species);
            if (!mon) return null;
            const sp = member.stat_points.spe;
            const now = finalStat("spe", mon.base_stats.spe, sp, member.nature);
            const max = finalStat("spe", mon.base_stats.spe, 32, "Timid");
            return (
              <tr key={member.species} className="border-t" style={{ borderColor: "var(--border)" }}>
                <td className="px-1 py-1" style={{ color: "var(--text)" }}>{member.species}</td>
                <td className="px-1 py-1 text-right tabular-nums" style={{ color: "var(--text-muted)" }}>{sp}</td>
                <td className="px-1 py-1 text-right font-semibold tabular-nums" style={{ color: "var(--accent)" }}>{now}</td>
                <td className="px-1 py-1 text-right tabular-nums" style={{ color: "var(--text-dim)" }}>{max}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

export function TeamPlanPanel({ team, pokedex }: Props) {
  const { t } = useTranslation();
  const { data: meta } = useQuery({
    queryKey: queryKeys.meta(team.format),
    queryFn: () => ipc.getMetaStats(team.format),
  });
  const members = team.members.filter((m) => m.species.trim());
  const plan = useMemo(() => {
    const byId = new Map(
      (meta?.pokemon ?? []).map((entry) => [canonicalSpeciesId(entry.species), entry]),
    );
    const candidates = members.map((member) => {
      const usage = byId.get(canonicalSpeciesId(member.species))?.usage_percent ?? 0;
      const roles = auditTeam([member]).roles.filter((r) => r.members.length > 0).length;
      const item = (member.item ?? "").toLowerCase();
      return {
        id: member.species,
        score: usage + roles * 2,
        mega:
          member.species.toLowerCase().includes("mega") ||
          item.endsWith("ite") ||
          item.endsWith("ite-x") ||
          item.endsWith("ite-y"),
      };
    });
    return selectPlan(candidates);
  }, [members, meta]);

  return (
    <section className="card space-y-3">
      <h2 className="flex items-center gap-1.5 text-sm font-semibold" style={{ color: "var(--text)" }}>
        <Target size={14} />
        {t("team_analysis.plan_title")}
      </h2>
      <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
        {t("team_analysis.plan_hint")}
      </p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {plan.picks.map((species) => {
          const lead = plan.leads.includes(species);
          const member = members.find((m) => m.species === species);
          return (
            <div
              key={species}
              className="flex items-center gap-2 rounded-lg border px-2 py-1.5"
              style={{
                borderColor: lead ? "var(--accent)" : "var(--border)",
                backgroundColor: lead ? "var(--accent-soft)" : "var(--bg-elev)",
              }}
            >
              <PokemonSprite url={showdownSpriteFor(species)} name={species} size={26} />
              <span className="min-w-0">
                <span className="block truncate text-xs font-medium" style={{ color: "var(--text)" }}>{species}</span>
                <span className="block text-[9px]" style={{ color: lead ? "var(--accent)" : "var(--text-dim)" }}>
                  {lead ? t("team_analysis.lead") : member?.item ?? "—"}
                </span>
              </span>
            </div>
          );
        })}
      </div>
      {plan.reserves.length > 0 && (
        <p className="text-[10px]" style={{ color: "var(--text-dim)" }}>
          {t("team_analysis.reserves", { species: plan.reserves.join(", ") })}
        </p>
      )}
      <p className="text-[10px]" style={{ color: "var(--text-dim)" }}>
        {t("team_analysis.one_mega")}
      </p>
    </section>
  );
}

export function TeamLegalityPanel({
  violations,
  loading,
}: {
  violations: Violation[];
  loading?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <section className="card space-y-2">
      <h2 className="flex items-center gap-1.5 text-sm font-semibold" style={{ color: "var(--text)" }}>
        <Shield size={14} />
        {t("team_analysis.legality_title")}
      </h2>
      {loading && (
        <p className="text-xs" style={{ color: "var(--text-muted)" }}>{t("common.loading")}</p>
      )}
      {!loading && violations.length === 0 && (
        <p className="flex items-center gap-1.5 text-xs" style={{ color: "var(--success, #22c55e)" }}>
          <CheckCircle2 size={13} />
          {t("team_analysis.legal")}
        </p>
      )}
      {violations.length > 0 && (
        <ul className="space-y-1 text-[11px]" style={{ color: "var(--warning)" }}>
          {violations.map((violation, index) => (
            <li key={index} className="flex items-start gap-1.5">
              <AlertTriangle size={11} className="mt-0.5 shrink-0" />
              {formatViolation(t, violation)}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
