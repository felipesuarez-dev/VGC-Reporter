import { useMemo, useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  FlaskConical,
  Swords,
} from "lucide-react";
import {
  calculate,
  Field,
  Generations,
  Move as CalcMove,
  Pokemon as CalcPokemon,
} from "@smogon/calc";
import { ipc } from "../lib/ipc";
import { queryKeys } from "../lib/queryKeys";
import {
  emptyTeamMember,
  type Nature,
  type Pokemon,
  type Team,
  type TeamMember,
  type TopTeam,
} from "../lib/types";
import { useDashboardStore } from "../stores/dashboardStore";
import { useTeamBuilder } from "../stores/teamBuilderStore";
import { useRegulationCatalog } from "../hooks/useRegulationCatalog";
import { SearchSelect } from "../components/ui/SearchSelect";
import { SegmentedControl, ToggleSwitch } from "../components/ui/FormControls";
import { PokemonSprite } from "../components/pokemon/PokemonSprite";
import { showdownSpriteFor } from "../lib/spriteUrl";
import { evsToStatPoints, statPointsToEvs } from "../lib/champions";
import { effectiveSpeed, speedOrder } from "../lib/competitive/speed";
import { selectPlan } from "../lib/competitive/plan";
import type { EvSpread } from "../lib/types";

const GEN = Generations.get(9);
const EMPTY_EVS: EvSpread = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };

type RivalMode = "top" | "paste" | "manual";

interface LabMember {
  member: TeamMember;
  calc: CalcPokemon | null;
}

interface Cell {
  out: number;
  outMove: string | null;
  incoming: number;
  incomingMove: string | null;
  order: "first" | "tie" | "second";
}

function toCalc(
  member: TeamMember,
  mode: "champions" | "classic",
): CalcPokemon | null {
  if (!member.species.trim()) return null;
  try {
    const evs =
      mode === "champions"
        ? statPointsToEvs(member.stat_points)
        : member.evs;
    return new CalcPokemon(GEN, member.species, {
      level: member.level,
      item: member.item ?? undefined,
      ability: member.ability ?? undefined,
      nature: (member.nature ?? undefined) as Nature | undefined,
      evs,
    });
  } catch {
    return null;
  }
}

function bestDamage(
  attacker: CalcPokemon,
  defender: CalcPokemon,
  moves: string[],
): { pct: number; move: string | null } {
  let best = 0;
  let bestMove: string | null = null;
  for (const name of moves.filter((m) => m.trim().length > 0)) {
    try {
      const move = new CalcMove(GEN, name.split(" / ")[0]);
      const result = calculate(GEN, attacker, defender, move, new Field());
      const damage = Array.isArray(result.damage)
        ? result.damage
        : [result.damage];
      const max = Number(damage[damage.length - 1] ?? 0);
      const hp = defender.maxHP();
      const pct = hp > 0 ? (max / hp) * 100 : 0;
      if (pct > best) {
        best = pct;
        bestMove = name;
      }
    } catch {
      // Illegal move for this format/species: skip it, never show 0% as real.
    }
  }
  return { pct: best, move: bestMove };
}

function topTeamToTeam(top: TopTeam, format: Team["format"]): Team {
  return {
    id: null,
    name: `${top.tournament} · ${top.player ?? ""}`.trim(),
    format,
    build_mode: "classic",
    notes: null,
    members: Array.from({ length: 6 }, (_, index) => {
      const m = top.members[index];
      if (!m) return emptyTeamMember();
      const evs = m.evs ?? EMPTY_EVS;
      return {
        ...emptyTeamMember(m.species),
        item: m.item,
        ability: m.ability,
        nature: (m.nature ?? null) as TeamMember["nature"],
        moves: [...m.moves],
        level: m.level ?? 50,
        evs,
        stat_points: evsToStatPoints(evs),
      };
    }),
    created_at: null,
    updated_at: null,
  };
}

function setToMember(species: string, set?: {
  item: string | null;
  ability: string | null;
  nature: string | null;
  moves: string[];
  evs: EvSpread;
}): TeamMember {
  return {
    ...emptyTeamMember(species),
    item: set?.item ?? null,
    ability: set?.ability ?? null,
    nature: (set?.nature ?? null) as TeamMember["nature"],
    moves: set?.moves.slice(0, 4) ?? [],
    evs: set?.evs ?? EMPTY_EVS,
    stat_points: evsToStatPoints(set?.evs ?? EMPTY_EVS),
  };
}

export function Lab() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const format = useDashboardStore((s) => s.format);
  const draft = useTeamBuilder((s) => s.team);
  const { regulations } = useRegulationCatalog();
  const [savedId, setSavedId] = useState<string>("draft");
  const [rivalMode, setRivalMode] = useState<RivalMode>("top");
  const [topIndex, setTopIndex] = useState(0);
  const [paste, setPaste] = useState("");
  const [pasteError, setPasteError] = useState<string | null>(null);
  const [manual, setManual] = useState<string[]>(Array(6).fill(""));
  const [tailwindOurs, setTailwindOurs] = useState(false);
  const [tailwindTheirs, setTailwindTheirs] = useState(false);
  const [trickRoom, setTrickRoom] = useState(false);

  const { data: teams = [] } = useQuery({
    queryKey: queryKeys.teams.list,
    queryFn: () => ipc.listTeams(),
  });
  const { data: topTeams } = useQuery({
    queryKey: queryKeys.topTeams(format, 20),
    queryFn: () => ipc.getTopTeams(format, 20),
  });
  const { data: pokedex = [] } = useQuery({
    queryKey: queryKeys.pokedex.all,
    queryFn: () => ipc.listPokemon(),
  });
  const manualQueries = useQueries({
    queries: manual.map((species) => ({
      queryKey: queryKeys.sets(species),
      queryFn: () => ipc.getPokemonSets(species),
      enabled: species.trim().length > 0,
    })),
  });

  const selectedRegulation = regulations.find((r) => r.id === format);
  const myTeam =
    savedId === "draft"
      ? draft
      : teams.find((team) => String(team.id) === savedId) ?? draft;
  const myMembers = useMemo(
    () => myTeam.members.filter((m) => m.species.trim().length > 0),
    [myTeam],
  );

  const topRival = useMemo<Team | null>(() => {
    const top = topTeams?.teams[topIndex];
    return top ? topTeamToTeam(top, format) : null;
  }, [topTeams, topIndex, format]);
  const manualRival = useMemo<Team | null>(() => {
    if (manual.every((species) => !species.trim())) return null;
    return {
      ...draft,
      name: t("lab.manual_rival"),
      members: manual.map((species, index) => {
        if (!species.trim()) return emptyTeamMember();
        const bundle = manualQueries[index]?.data;
        return setToMember(species, bundle?.doubles[0]);
      }),
    };
  }, [draft, manual, manualQueries, t]);
  const rivalTeam =
    rivalMode === "top" ? topRival : rivalMode === "manual" ? manualRival : null;

  const myCalc: LabMember[] = useMemo(
    () =>
      myMembers.map((member) => ({
        member,
        calc: toCalc(member, myTeam.build_mode),
      })),
    [myMembers, myTeam.build_mode],
  );
  const [pastedTeam, setPastedTeam] = useState<Team | null>(null);
  const effectiveRival = rivalMode === "paste" ? pastedTeam : rivalTeam;
  const activeRivalMembers = useMemo(
    () =>
      (effectiveRival?.members ?? []).filter(
        (m) => m.species.trim().length > 0,
      ),
    [effectiveRival],
  );
  const activeRivalCalc: LabMember[] = useMemo(
    () =>
      activeRivalMembers.map((member) => ({
        member,
        calc: toCalc(member, effectiveRival?.build_mode ?? "classic"),
      })),
    [activeRivalMembers, effectiveRival?.build_mode],
  );

  const activeMatrix = useMemo<Cell[][]>(() => {
    return myCalc.map((ours) =>
      activeRivalCalc.map((theirs) => {
        if (!ours.calc || !theirs.calc) {
          return {
            out: 0,
            outMove: null,
            incoming: 0,
            incomingMove: null,
            order: "tie" as const,
          };
        }
        const out = bestDamage(ours.calc, theirs.calc, ours.member.moves);
        const incoming = bestDamage(theirs.calc, ours.calc, theirs.member.moves);
        const ourSpeed = effectiveSpeed(ours.calc.stats.spe, {
          tailwind: tailwindOurs,
          trickRoom,
        });
        const theirSpeed = effectiveSpeed(theirs.calc.stats.spe, {
          tailwind: tailwindTheirs,
          trickRoom,
        });
        return {
          out: out.pct,
          outMove: out.move,
          incoming: incoming.pct,
          incomingMove: incoming.move,
          order: speedOrder(ourSpeed, theirSpeed, trickRoom),
        };
      }),
    );
  }, [myCalc, activeRivalCalc, tailwindOurs, tailwindTheirs, trickRoom]);

  const plan = useMemo(() => {
    const candidates = myCalc.map((entry, index) => {
      const row = activeMatrix[index] ?? [];
      const out = row.length
        ? row.reduce((sum, cell) => sum + cell.out, 0) / row.length
        : 0;
      const incoming = row.length
        ? row.reduce((sum, cell) => sum + cell.incoming, 0) / row.length
        : 0;
      const speedWins = row.filter((cell) => cell.order === "first").length;
      const item = (entry.member.item ?? "").toLowerCase();
      const isMega =
        entry.member.species.toLowerCase().includes("mega") ||
        item.endsWith("ite") ||
        item.endsWith("ite-x") ||
        item.endsWith("ite-y");
      return {
        id: entry.member.species,
        score: out - incoming * 0.8 + speedWins * 3,
        mega: isMega,
      };
    });
    return selectPlan(candidates);
  }, [myCalc, activeMatrix]);

  const incomplete =
    myMembers.some((m) => m.moves.filter((mv) => mv.trim()).length < 4) ||
    activeRivalMembers.some(
      (m) => m.moves.filter((mv) => mv.trim()).length < 4,
    );
  const setProbable = rivalMode === "manual";
  const ready =
    myCalc.length > 0 &&
    activeRivalCalc.length > 0 &&
    myCalc.some((m) => m.calc) &&
    activeRivalCalc.some((m) => m.calc);

  const importPaste = async () => {
    setPasteError(null);
    try {
      const team = await ipc.importShowdownText(paste);
      setRivalMode("paste");
      setPastedTeam(team);
    } catch (error) {
      setPasteError((error as Error).message);
    }
  };

  return (
    <div className="space-y-5">
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <FlaskConical size={22} />
          {t("lab.title")}
        </h1>
        <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
          {t("lab.subtitle")}
        </p>
      </header>

      <section className="card grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div>
          <label className="label">{t("lab.my_team")}</label>
          <SearchSelect
            value={
              savedId === "draft"
                ? draft
                : teams.find((team) => String(team.id) === savedId) ?? draft
            }
            options={[draft, ...teams]}
            onChange={(team) => setSavedId(team?.id != null ? String(team.id) : "draft")}
            getOptionLabel={(team) =>
              team.id == null
                ? t("lab.draft_team")
                : `${team.name || t("lab.unnamed")} (${team.members.filter((m) => m.species).length}/6)`
            }
            getOptionKey={(team) => String(team.id ?? "draft")}
            className="mt-1"
          />
          <div className="mt-2 text-[10px]" style={{ color: "var(--text-dim)" }}>
            {selectedRegulation?.label ?? format} ·{" "}
            {selectedRegulation?.active_season?.name ?? t("lab.no_season")}
          </div>
        </div>

        <div>
          <label className="label">{t("lab.rival")}</label>
          <SegmentedControl
            value={rivalMode}
            onChange={setRivalMode}
            options={[
              { value: "top", label: t("lab.rival_top") },
              { value: "paste", label: t("lab.rival_paste") },
              { value: "manual", label: t("lab.rival_manual") },
            ]}
            className="mt-1"
          />
        </div>
      </section>

      {rivalMode === "top" && (
        <section className="card space-y-2">
          <SearchSelect
            value={topTeams?.teams[topIndex] ?? null}
            options={topTeams?.teams ?? []}
            onChange={(team) => setTopIndex(team ? topTeams?.teams.indexOf(team) ?? 0 : -1)}
            getOptionLabel={(team) =>
              `${team.tournament} · ${team.player ?? "—"}${team.placing ? ` · #${team.placing}` : ""}`
            }
            getOptionKey={(team) => `${team.tournament}-${team.player}-${team.placing}`}
            placeholder={t("lab.pick_top_team")}
          />
          <p className="text-[10px]" style={{ color: "var(--text-dim)" }}>
            {topTeams
              ? t("lab.top_teams_source", {
                  teams: topTeams.meta.teams_analyzed,
                  source: topTeams.meta.source,
                })
              : t("common.loading")}
          </p>
        </section>
      )}

      {rivalMode === "paste" && (
        <section className="card space-y-2">
          <textarea
            className="input min-h-[9rem] w-full font-mono text-xs"
            placeholder={t("lab.paste_placeholder")}
            value={paste}
            onChange={(event) => setPaste(event.target.value)}
          />
          <div className="flex items-center gap-2">
            <button type="button" className="btn h-8 text-xs" onClick={() => void importPaste()}>
              {t("lab.import_paste")}
            </button>
            {pasteError && (
              <span className="text-[11px]" style={{ color: "var(--danger)" }}>{pasteError}</span>
            )}
          </div>
        </section>
      )}

      {rivalMode === "manual" && (
        <section className="card grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {manual.map((species, index) => (
            <div key={index}>
              <label className="label">{t("lab.slot", { slot: index + 1 })}</label>
              <SearchSelect
                value={pokedex.find((p) => p.name === species) ?? null}
                options={pokedex}
                onChange={(value) => {
                  const next = [...manual];
                  next[index] = value?.name ?? "";
                  setManual(next);
                }}
                getOptionLabel={(p: Pokemon) => p.name}
                getOptionKey={(p: Pokemon) => p.id}
                className="mt-1"
              />
            </div>
          ))}
        </section>
      )}

      <section className="card grid grid-cols-1 gap-x-6 gap-y-1 md:grid-cols-3">
        <ToggleSwitch checked={tailwindOurs} onChange={setTailwindOurs} label={t("lab.tailwind_ours")} />
        <ToggleSwitch checked={tailwindTheirs} onChange={setTailwindTheirs} label={t("lab.tailwind_theirs")} />
        <ToggleSwitch checked={trickRoom} onChange={setTrickRoom} label={t("lab.trick_room")} />
      </section>

      {!ready && (
        <div className="card text-sm" style={{ color: "var(--text-muted)" }}>
          {t("lab.empty_hint")}
        </div>
      )}

      {ready && (
        <>
          {incomplete && (
            <div
              className="flex items-start gap-2 rounded-lg border px-3 py-2 text-xs"
              style={{ borderColor: "var(--warning)", color: "var(--warning)" }}
            >
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              {t("lab.incomplete_set")}
            </div>
          )}
          {setProbable && !incomplete && (
            <div
              className="flex items-start gap-2 rounded-lg border px-3 py-2 text-xs"
              style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}
            >
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              {t("lab.probable_set")}
            </div>
          )}

          <section className="card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold" style={{ color: "var(--text)" }}>
                <Swords size={14} />
                {t("lab.plan_title")}
              </h2>
              <span className="text-[10px]" style={{ color: "var(--text-dim)" }}>
                {t("lab.one_mega")}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {plan.picks.map((species) => {
                const member = myMembers.find((m) => m.species === species);
                const lead = plan.leads.includes(species);
                return (
                  <div
                    key={species}
                    className="flex items-center gap-2 rounded-lg border px-2 py-1.5"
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
                      <span className="block text-[9px]" style={{ color: lead ? "var(--accent)" : "var(--text-dim)" }}>
                        {lead ? t("lab.lead") : member?.item ?? "—"}
                      </span>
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

          <section className="card overflow-x-auto">
            <h2 className="mb-2 text-sm font-semibold" style={{ color: "var(--text)" }}>
              {t("lab.matrix_title")}
            </h2>
            <table className="min-w-[42rem] text-left text-[10px]">
              <thead>
                <tr style={{ color: "var(--text-dim)" }}>
                  <th className="px-1 py-1 font-medium">{t("lab.ours_theirs")}</th>
                  {activeRivalMembers.map((member) => (
                    <th key={member.species} className="px-1 py-1 font-medium">
                      <span className="flex flex-col items-center gap-0.5">
                        <PokemonSprite url={showdownSpriteFor(member.species)} name={member.species} size={26} />
                        <span className="max-w-[5rem] truncate">{member.species}</span>
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {myMembers.map((member, rowIndex) => (
                  <tr key={member.species} className="border-t" style={{ borderColor: "var(--border)" }}>
                    <th className="px-1 py-1 text-left font-medium" style={{ color: "var(--text)" }}>
                      <span className="flex items-center gap-1">
                        <PokemonSprite url={showdownSpriteFor(member.species)} name={member.species} size={24} />
                        <span className="max-w-[6rem] truncate">{member.species}</span>
                      </span>
                    </th>
                    {activeRivalMembers.map((rival, colIndex) => {
                      const cell = activeMatrix[rowIndex]?.[colIndex];
                      if (!cell) return <td key={rival.species} />;
                      return (
                        <td key={rival.species} className="px-1 py-1 text-center tabular-nums">
                          <div style={{ color: cell.out >= cell.incoming ? "var(--success, #22c55e)" : "var(--danger, #ef4444)" }}>
                            {cell.out.toFixed(0)}% / {cell.incoming.toFixed(0)}%
                          </div>
                          <div className="flex items-center justify-center gap-0.5" style={{ color: cell.order === "first" ? "var(--success, #22c55e)" : cell.order === "second" ? "var(--danger, #ef4444)" : "var(--warning)" }}>
                            {cell.order === "first" ? <ArrowRight size={9} /> : cell.order === "second" ? <ArrowLeft size={9} /> : "="}
                            {cell.outMove ?? "—"}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="card space-y-2">
            <h2 className="text-sm font-semibold" style={{ color: "var(--text)" }}>
              {t("lab.turn_order")}
            </h2>
            <table className="w-full text-left text-xs">
              <thead>
                <tr style={{ color: "var(--text-dim)" }}>
                  <th className="px-1 py-1 font-medium">{t("lab.lead")}</th>
                  <th className="px-1 py-1 font-medium">{t("meta.source")}</th>
                  <th className="px-1 py-1 text-right font-medium">{t("lab.order")}</th>
                  <th className="px-1 py-1 text-right font-medium">{t("lab.damage")}</th>
                </tr>
              </thead>
              <tbody>
                {plan.leads.map((species) => {
                  const rowIndex = myMembers.findIndex((m) => m.species === species);
                  return activeRivalMembers.slice(0, 4).map((rival, colIndex) => {
                    const cell = activeMatrix[rowIndex]?.[colIndex];
                    if (!cell) return null;
                    return (
                      <tr key={`${species}-${rival.species}`} className="border-t" style={{ borderColor: "var(--border)" }}>
                        <td className="px-1 py-1" style={{ color: "var(--text)" }}>{species}</td>
                        <td className="px-1 py-1" style={{ color: "var(--text-muted)" }}>{rival.species}</td>
                        <td className="px-1 py-1 text-right" style={{ color: cell.order === "first" ? "var(--success, #22c55e)" : "var(--danger, #ef4444)" }}>
                          {cell.order === "first" ? t("lab.we_first") : cell.order === "second" ? t("lab.they_first") : t("lab.tie")}
                        </td>
                        <td className="px-1 py-1 text-right tabular-nums" style={{ color: "var(--text)" }}>
                          {cell.out.toFixed(0)}% · {cell.outMove ?? "—"}
                        </td>
                      </tr>
                    );
                  });
                })}
              </tbody>
            </table>
          </section>

          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-ghost h-9 text-xs" onClick={() => navigate("/team-builder")}>
              {t("lab.open_builder")}
            </button>
            <button type="button" className="btn-ghost h-9 text-xs" onClick={() => navigate("/coach")} disabled>
              {t("lab.analyze_coach")}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
