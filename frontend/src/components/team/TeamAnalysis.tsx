import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { AlertTriangle, CheckCircle2, Gauge, Shield, Sparkles, Target } from "lucide-react";
import { ipc } from "../../lib/ipc";
import { queryKeys } from "../../lib/queryKeys";
import { canonicalSpeciesId, type Pokemon, type PokemonType, type Team, type Violation } from "../../lib/types";
import { formatViolation, typeLabel } from "../../lib/labels";
import { useLocalize } from "../../hooks/useTranslations";
import { defensiveMultiplier } from "../../lib/typeChart";
import { auditTeam, roleLabel } from "../../lib/competitive/audit";
import { analyzeTeamCoverage } from "../../lib/competitive/coverage";
import { finalStat } from "../../lib/competitive/stats";
import { selectPlan } from "../../lib/competitive/plan";
import { buildMegaStoneIndex, isMegaHolder, strayMegaStones } from "../../lib/competitive/mega";
import { useMegaStones } from "../../hooks/useMegaStones";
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
  const localize = useLocalize();
  const stones = useMegaStones();
  const megaIndex = useMemo(() => buildMegaStoneIndex(stones.data ?? []), [stones.data]);
  const strays = strayMegaStones(members, megaIndex);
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
            const gap = audit.missing.includes(role.role);
            return (
              <div
                key={role.role}
                className="flex items-start gap-2 rounded-lg border px-2 py-1.5"
                style={{
                  borderColor: gap ? "var(--warning)" : "var(--border)",
                  backgroundColor: "var(--bg-elev)",
                }}
              >
                {ok ? (
                  <CheckCircle2 size={13} className="mt-0.5 shrink-0" style={{ color: "var(--success, #22c55e)" }} />
                ) : (
                  <AlertTriangle
                    size={13}
                    className="mt-0.5 shrink-0"
                    style={{ color: gap ? "var(--warning)" : "var(--text-dim)" }}
                  />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-medium" style={{ color: "var(--text)" }}>
                    {roleLabel(t, role.role)}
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
        {strays.map((stray) => (
          <p
            key={`${stray.species}-${stray.item}`}
            className="flex items-start gap-1.5 text-[11px]"
            style={{ color: "var(--warning)" }}
          >
            <AlertTriangle size={12} className="mt-0.5 shrink-0" />
            {t("team_analysis.stray_stone", {
              species: stray.species,
              item: localize("item", stray.item) || stray.item,
            })}
          </p>
        ))}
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
                {typeLabel(t, type)} ×{coverage.weak[type]}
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
  const coveredTypes = TYPE_ORDER.filter((type) => !coverage.unprotected.includes(type));
  // Tap a type (row) or a Pokémon (column) to cross them at a glance.
  const [focusType, setFocusType] = useState<string | null>(null);
  const [focusSpecies, setFocusSpecies] = useState<string | null>(null);
  const focusing = focusType !== null || focusSpecies !== null;
  const inFocus = (type: string, species: string) =>
    !focusing || type === focusType || species === focusSpecies;
  const ring = "inset 0 0 0 2px var(--accent)";
  return (
    <div className="space-y-3">
      <section className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <CoverageStat
          label={t("team_analysis.shared_weaknesses")}
          value={coverage.sharedWeaknesses.length}
          tone={coverage.sharedWeaknesses.length > 0 ? "warning" : "success"}
          detail={coverage.sharedWeaknesses
            .slice(0, 3)
            .map((type) => `${typeLabel(t, type)} ×${coverage.weak[type]}`)
            .join(" · ")}
        />
        <CoverageStat
          label={t("team_analysis.offensive_gaps")}
          value={coverage.offensiveGaps.length}
          tone="neutral"
          detail={coverage.offensiveGaps
            .slice(0, 4)
            .map((type) => typeLabel(t, type))
            .join(", ")}
        />
        <CoverageStat
          label={t("team_analysis.unprotected")}
          value={coverage.unprotected.length}
          tone={coverage.unprotected.length > 0 ? "danger" : "success"}
          detail={coverage.unprotected
            .slice(0, 4)
            .map((type) => typeLabel(t, type))
            .join(", ")}
        />
        <CoverageStat
          label={t("team_analysis.types_covered")}
          value={`${coveredTypes.length}/${TYPE_ORDER.length}`}
          tone="success"
          detail={coveredTypes
            .slice(0, 4)
            .map((type) => typeLabel(t, type))
            .join(", ")}
        />
      </section>

      <section className="card space-y-2">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold" style={{ color: "var(--text)" }}>
              {t("team_analysis.coverage_title")}
            </h2>
            <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
              {t("team_analysis.coverage_hint")}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-[9px]" style={{ color: "var(--text-dim)" }}>
            <span><b style={{ color: "var(--danger)" }}>×4 / ×2</b> {t("team_analysis.weak")}</span>
            <span><b style={{ color: "var(--success)" }}>÷2 / ÷4</b> {t("team_analysis.resists")}</span>
            <span><b style={{ color: "var(--success)" }}>0×</b> {t("type_lab.immune")}</span>
            <span><b>—</b> {t("team_analysis.neutral")}</span>
          </div>
        </div>
        <div className="overflow-x-auto rounded-lg border" style={{ borderColor: "var(--border)" }}>
          <table className="w-full min-w-[38rem] border-collapse text-left text-[10px]">
            <thead>
              <tr style={{ color: "var(--text-dim)" }}>
                <th
                  className="sticky left-0 z-10 px-2 py-1.5 font-medium"
                  style={{ backgroundColor: "var(--bg-elev)" }}
                >
                  {t("team_analysis.type")}
                </th>
                {members.map((member) => {
                  const active = focusSpecies === member.species;
                  return (
                    <th
                      key={member.species}
                      className="px-1 py-1.5 text-center font-medium transition-colors"
                      style={active ? { backgroundColor: "var(--accent-soft)", color: "var(--accent)" } : undefined}
                    >
                      <button
                        type="button"
                        aria-pressed={active}
                        className="flex w-full flex-col items-center gap-0.5 rounded"
                        onClick={() => setFocusSpecies(active ? null : member.species)}
                      >
                        <PokemonSprite url={showdownSpriteFor(member.species)} name={member.species} size={22} />
                        <span className="max-w-[5rem] truncate">{member.species}</span>
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {TYPE_ORDER.map((type) => (
                <tr key={type} className="border-t" style={{ borderColor: "var(--border)" }}>
                  <td
                    className="sticky left-0 z-10 px-2 py-1 font-medium"
                    style={{
                      backgroundColor: focusType === type ? "var(--accent-soft)" : "var(--bg-elev)",
                      color: focusType === type ? "var(--accent)" : "var(--text)",
                    }}
                  >
                    <button
                      type="button"
                      aria-pressed={focusType === type}
                      className="w-full text-left"
                      onClick={() => setFocusType(focusType === type ? null : type)}
                    >
                      {typeLabel(t, type)}
                    </button>
                  </td>
                  {members.map((member) => {
                    const mon = pokedex.find(
                      (p) => p.id === member.species || p.name === member.species,
                    );
                    const mult = mon ? defensiveMultiplierFor(mon.types, type) : 1;
                    const style =
                      mult >= 4
                        ? { backgroundColor: "rgba(239,68,68,.18)", color: "#fca5a5" }
                        : mult >= 2
                          ? { backgroundColor: "rgba(239,68,68,.08)", color: "#fca5a5" }
                          : mult <= 0.25
                            ? { backgroundColor: "rgba(34,197,94,.18)", color: "#86efac" }
                            : mult < 1
                              ? { backgroundColor: "rgba(34,197,94,.08)", color: "#86efac" }
                              : { color: "var(--text-dim)" };
                    return (
                      <td
                        key={member.species}
                        className="px-1 py-1 text-center font-semibold tabular-nums transition-opacity duration-150"
                        style={{
                          ...style,
                          opacity: inFocus(type, member.species) ? 1 : 0.35,
                          // Only the crossing cell gets the ring; the rest of the
                          // row/column stays lit while everything else dims.
                          boxShadow:
                            type === focusType && member.species === focusSpecies ? ring : undefined,
                        }}
                      >
                        {mult === 0
                          ? "0×"
                          : mult >= 2
                            ? `×${mult}`
                            : mult <= 0.5
                              ? `÷${1 / mult}`
                              : mult < 1
                                ? "÷2"
                                : "—"}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-[9px]" style={{ color: "var(--text-dim)" }}>
          {t("team_analysis.coverage_note")}
        </p>
      </section>
    </div>
  );
}

function CoverageStat({
  label,
  value,
  tone,
  detail,
}: {
  label: string;
  value: number | string;
  tone: "success" | "warning" | "danger" | "neutral";
  detail?: string;
}) {
  const color =
    tone === "success"
      ? "var(--success)"
      : tone === "warning"
        ? "var(--warning)"
        : tone === "danger"
          ? "var(--danger)"
          : "var(--text)";
  return (
    <div className="card p-3">
      <div className="text-[9px] uppercase tracking-wide" style={{ color: "var(--text-dim)" }}>
        {label}
      </div>
      <div className="mt-1 text-xl font-black tabular-nums" style={{ color }}>
        {value}
      </div>
      {detail && (
        <div className="mt-0.5 truncate text-[9px]" style={{ color: "var(--text-dim)" }}>
          {detail}
        </div>
      )}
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
  const localize = useLocalize();
  const stones = useMegaStones();
  const megaIndex = useMemo(() => buildMegaStoneIndex(stones.data ?? []), [stones.data]);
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
      return {
        id: member.species,
        score: usage + roles * 2,
        mega: isMegaHolder(member, megaIndex),
      };
    });
    return selectPlan(candidates);
  }, [members, meta, megaIndex]);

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
                <span className="block truncate text-[9px]" style={{ color: lead ? "var(--accent)" : "var(--text-dim)" }}>
                  {lead
                    ? `${t("team_analysis.lead")} · ${localize("item", member?.item) || "—"}`
                    : localize("item", member?.item) || "—"}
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
  const localize = useLocalize();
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
              {formatViolation(t, violation, localize)}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
