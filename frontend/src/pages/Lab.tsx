import { useEffect, useMemo, useRef, useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  FlaskConical,
  Swords,
} from "lucide-react";
import { Field, type Pokemon as CalcPokemon } from "@smogon/calc";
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
import { useCoachHandoffStore } from "../stores/coachHandoffStore";
import { useRegulationCatalog } from "../hooks/useRegulationCatalog";
import { useLocalize, useTranslationTable } from "../hooks/useTranslations";
import { officialTopTeams } from "../lib/officialTopTeams";
import { SegmentedControl, ToggleSwitch } from "../components/ui/FormControls";
import {
  TeamSourceCard,
  type TeamSideState,
} from "../components/lab/TeamSourceCard";
import { PokemonSprite } from "../components/pokemon/PokemonSprite";
import { showdownSpriteFor } from "../lib/spriteUrl";
import { evsToStatPoints } from "../lib/champions";
import { speedOrder } from "../lib/competitive/speed";
import { selectPlan } from "../lib/competitive/plan";
import {
  bestDamage,
  buildMoveIndex,
  buildPokedexIndex,
  koLabel,
  speedFor,
  toCalcPokemon,
  type DamageState,
  type PokedexIndex,
} from "../lib/competitive/calc";
import {
  collectSetters,
  DEFAULT_FIELD,
  mergeSetters,
  sameField,
  sanitizeField,
  TERRAINS,
  WEATHERS,
  type FieldOwner,
  type LabTerrain,
  type LabWeather,
  type LabFieldState,
} from "../lib/competitive/field";
import type { EvSpread } from "../lib/types";

const EMPTY_EVS: EvSpread = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };

interface LabMember {
  member: TeamMember;
  calc: CalcPokemon | null;
  error: "species" | null;
}

interface Cell {
  out: number | null;
  outMove: string | null;
  outState: DamageState;
  incoming: number | null;
  incomingMove: string | null;
  incomingState: DamageState;
  order: "first" | "tie" | "second";
}

function toCalc(
  member: TeamMember,
  mode: "champions" | "classic",
  index: PokedexIndex,
): LabMember {
  const result = toCalcPokemon(member, mode, index);
  return { member, calc: result.pokemon, error: result.error };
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

function initialSide(source: TeamSideState["source"]): TeamSideState {
  return {
    source,
    savedId: "",
    topIndex: 0,
    officialIndex: 0,
    paste: "",
    pastedTeam: null,
    manual: Array(6).fill(""),
    probableSets: true,
  };
}

function useManualTeam(
  manual: string[],
  probableSets: boolean,
  format: Team["format"],
  name: string,
): Team | null {
  const queries = useQueries({
    queries: manual.map((species) => ({
      queryKey: queryKeys.sets(species),
      queryFn: () => ipc.getPokemonSets(species),
      enabled: species.trim().length > 0,
    })),
  });
  return useMemo(() => {
    if (manual.every((species) => !species.trim())) return null;
    return {
      id: null,
      name,
      format,
      build_mode: "classic",
      notes: null,
      members: manual.map((species, index) =>
        species.trim()
          ? setToMember(
              species,
              probableSets ? queries[index]?.data?.doubles[0] : undefined,
            )
          : emptyTeamMember(),
      ),
      created_at: null,
      updated_at: null,
    };
  }, [manual, probableSets, queries, format, name]);
}

interface SideData {
  draft: Team;
  teams: Team[];
  topTeams: TopTeam[];
  officialTeams: TopTeam[];
  manualTeam: Team | null;
  format: Team["format"];
}

function resolveSideTeam(state: TeamSideState, data: SideData): Team | null {
  switch (state.source) {
    case "draft":
      return data.draft;
    case "saved":
      return (
        data.teams.find((team) => String(team.id) === state.savedId) ??
        data.teams[0] ??
        null
      );
    case "top": {
      const top = data.topTeams[state.topIndex] ?? data.topTeams[0];
      return top ? topTeamToTeam(top, data.format) : null;
    }
    case "official": {
      const top = data.officialTeams[state.officialIndex] ?? data.officialTeams[0];
      return top ? topTeamToTeam(top, data.format) : null;
    }
    case "paste":
      return state.pastedTeam;
    case "manual":
      return data.manualTeam;
  }
}

export function Lab() {
  const { t, i18n } = useTranslation();
  const localize = useLocalize();
  const navigate = useNavigate();
  const location = useLocation();
  const initialImport = useRef(
    location.state as
      | { importedTeam?: Team; paste?: string; side?: "mine" | "rival" }
      | null,
  ).current;
  const format = useDashboardStore((s) => s.format);
  const draft = useTeamBuilder((s) => s.team);
  const setHandoff = useCoachHandoffStore((s) => s.setHandoff);
  const { regulations } = useRegulationCatalog();
  const [mySide, setMySide] = useState<TeamSideState>(() =>
    initialImport?.importedTeam && initialImport.side !== "rival"
      ? {
          ...initialSide("paste"),
          pastedTeam: initialImport.importedTeam,
          paste: initialImport.paste ?? "",
        }
      : initialSide("draft"),
  );
  const [rivalSide, setRivalSide] = useState<TeamSideState>(() =>
    initialImport?.importedTeam && initialImport.side === "rival"
      ? {
          ...initialSide("paste"),
          pastedTeam: initialImport.importedTeam,
          paste: initialImport.paste ?? "",
        }
      : initialSide("top"),
  );
  const [pasteErrors, setPasteErrors] = useState<Record<"mine" | "rival", string | null>>({
    mine: null,
    rival: null,
  });
  const [field, setField] = useState<LabFieldState>(DEFAULT_FIELD);

  const officialEnabled =
    mySide.source === "official" || rivalSide.source === "official";

  const { data: teams = [] } = useQuery({
    queryKey: queryKeys.teams.list,
    queryFn: () => ipc.listTeams(),
  });
  const { data: topTeams } = useQuery({
    queryKey: queryKeys.topTeams(format, 20),
    queryFn: () => ipc.getTopTeams(format, 20),
  });
  const officialReport = useQuery({
    queryKey: queryKeys.championsReport(format, 20, null, null),
    queryFn: () => ipc.listChampionsTournaments(format, 20),
    staleTime: 30 * 60 * 1000,
    enabled: officialEnabled,
  });
  const officialEvents = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return (officialReport.data?.official_tournaments ?? [])
      .filter(
        (event) =>
          event.source === "play-pokemon" &&
          event.date &&
          (event.end_date ?? event.date) <= today,
      )
      .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))
      .slice(0, 4);
  }, [officialReport.data]);
  const officialQueries = useQueries({
    queries: officialEvents.map((event) => ({
      queryKey: queryKeys.officialTeams(event.name, event.date),
      queryFn: () => ipc.getOfficialTournamentTeams(event.name, event.date),
      staleTime: 30 * 60 * 1000,
      enabled: officialEnabled,
    })),
  });
  const officialTeams = useMemo(
    () =>
      officialQueries.flatMap((query) =>
        query.data ? officialTopTeams(query.data) : [],
      ),
    [officialQueries],
  );
  const officialLoading =
    officialReport.isLoading || officialQueries.some((query) => query.isLoading);
  const { data: pokedex = [] } = useQuery({
    queryKey: queryKeys.pokedex.all,
    queryFn: () => ipc.listPokemon(),
  });
  const { data: translationTable } = useTranslationTable();
  const pokedexIndex = useMemo(() => buildPokedexIndex(pokedex), [pokedex]);
  const moveIndex = useMemo(
    () => buildMoveIndex(translationTable),
    [translationTable],
  );
  const myManualTeam = useManualTeam(
    mySide.manual,
    mySide.probableSets,
    format,
    t("lab.my_team"),
  );
  const rivalManualTeam = useManualTeam(
    rivalSide.manual,
    rivalSide.probableSets,
    format,
    t("lab.rival"),
  );
  const sideData: SideData = {
    draft,
    teams,
    topTeams: topTeams?.teams ?? [],
    officialTeams,
    manualTeam: myManualTeam,
    format,
  };
  const rivalData: SideData = { ...sideData, manualTeam: rivalManualTeam };
  const myTeam = resolveSideTeam(mySide, sideData);
  const rivalTeam = resolveSideTeam(rivalSide, rivalData);

  const selectedRegulation = regulations.find((r) => r.id === format);
  const selectedRegulationLabel = selectedRegulation?.label ?? format;
  const selectedSeason = selectedRegulation?.active_season?.name ?? null;
  const myMembers = useMemo(
    () => (myTeam?.members ?? []).filter((m) => m.species.trim().length > 0),
    [myTeam],
  );
  const myCalc: LabMember[] = useMemo(
    () =>
      myMembers.map((member) =>
        toCalc(member, myTeam?.build_mode ?? "classic", pokedexIndex),
      ),
    [myMembers, myTeam?.build_mode, pokedexIndex],
  );
  const activeRivalMembers = useMemo(
    () =>
      (rivalTeam?.members ?? []).filter(
        (m) => m.species.trim().length > 0,
      ),
    [rivalTeam],
  );
  const activeRivalCalc: LabMember[] = useMemo(
    () =>
      activeRivalMembers.map((member) =>
        toCalc(member, rivalTeam?.build_mode ?? "classic", pokedexIndex),
      ),
    [activeRivalMembers, rivalTeam?.build_mode, pokedexIndex],
  );

  const setters = useMemo(
    () =>
      mergeSetters(
        collectSetters(myMembers),
        collectSetters(activeRivalMembers),
      ),
    [myMembers, activeRivalMembers],
  );
  const sanitized = useMemo(
    () => sanitizeField(field, setters),
    [field, setters],
  );
  const activeField = sanitized.field;
  const cleared = sanitized.cleared;
  useEffect(() => {
    setField((current) =>
      sameField(current, activeField) ? current : activeField,
    );
  }, [activeField]);

  const baseField = useMemo(
    () => ({
      weather: activeField.weather ?? undefined,
      terrain: activeField.terrain ?? undefined,
      isGravity: activeField.gravity,
      isFairyAura: activeField.fairyAura,
      isDarkAura: activeField.darkAura,
      isAuraBreak: activeField.auraBreak,
      isBeadsOfRuin: activeField.beadsOfRuin,
      isSwordOfRuin: activeField.swordOfRuin,
      isTabletsOfRuin: activeField.tabletsOfRuin,
      isVesselOfRuin: activeField.vesselOfRuin,
    }),
    [
      activeField.weather,
      activeField.terrain,
      activeField.gravity,
      activeField.fairyAura,
      activeField.darkAura,
      activeField.auraBreak,
      activeField.beadsOfRuin,
      activeField.swordOfRuin,
      activeField.tabletsOfRuin,
      activeField.vesselOfRuin,
    ],
  );

  const activeMatrix = useMemo<Cell[][]>(() => {
    return myCalc.map((ours) =>
      activeRivalCalc.map((theirs) => {
        if (!ours.calc || !theirs.calc) {
          return {
            out: null,
            outMove: null,
            outState: "unknown" as const,
            incoming: null,
            incomingMove: null,
            incomingState: "unknown" as const,
            order: "tie" as const,
          };
        }
        const ourField = new Field(baseField);
        ourField.attackerSide.isHelpingHand = activeField.helpingHandMine;
        ourField.defenderSide.isReflect = activeField.reflectRival;
        ourField.defenderSide.isLightScreen = activeField.lightScreenRival;
        ourField.defenderSide.isAuroraVeil = activeField.auroraVeilRival;
        ourField.defenderSide.isFriendGuard = activeField.friendGuardRival;

        const theirField = new Field(baseField);
        theirField.attackerSide.isHelpingHand = activeField.helpingHandRival;
        theirField.defenderSide.isReflect = activeField.reflectMine;
        theirField.defenderSide.isLightScreen = activeField.lightScreenMine;
        theirField.defenderSide.isAuroraVeil = activeField.auroraVeilMine;
        theirField.defenderSide.isFriendGuard = activeField.friendGuardMine;

        const out = bestDamage(
          ours.calc,
          theirs.calc,
          ours.member.moves,
          ourField,
          moveIndex,
          activeField.damageMode,
          activeField.crit,
          activeField.intimidateRival ? -1 : 0,
        );
        const incoming = bestDamage(
          theirs.calc,
          ours.calc,
          theirs.member.moves,
          theirField,
          moveIndex,
          activeField.damageMode,
          activeField.crit,
          activeField.intimidateMine ? -1 : 0,
        );
        const ourSpeed = speedFor(
          ours.calc,
          ours.member,
          activeField,
          "mine",
        );
        const theirSpeed = speedFor(
          theirs.calc,
          theirs.member,
          activeField,
          "rival",
        );
        return {
          out: out.pct,
          outMove: out.move,
          outState: out.state,
          incoming: incoming.pct,
          incomingMove: incoming.move,
          incomingState: incoming.state,
          order: speedOrder(ourSpeed, theirSpeed, activeField.trickRoom),
        };
      }),
    );
  }, [
    myCalc,
    activeRivalCalc,
    baseField,
    moveIndex,
    activeField,
  ]);

  const plan = useMemo(() => {
    const candidates = myCalc.map((entry, index) => {
      const row = activeMatrix[index] ?? [];
      const valid = row.filter(
        (cell) => cell.out !== null && cell.incoming !== null,
      );
      const out = valid.length
        ? valid.reduce((sum, cell) => sum + (cell.out ?? 0), 0) / valid.length
        : 0;
      const incoming = valid.length
        ? valid.reduce((sum, cell) => sum + (cell.incoming ?? 0), 0) /
          valid.length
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
  const ready =
    myCalc.length > 0 &&
    activeRivalCalc.length > 0 &&
    myCalc.some((m) => m.calc) &&
    activeRivalCalc.some((m) => m.calc);
  const noMoves =
    (myMembers.length > 0 &&
      myMembers.every((m) => m.moves.every((move) => !move.trim()))) ||
    (activeRivalMembers.length > 0 &&
      activeRivalMembers.every((m) =>
        m.moves.every((move) => !move.trim()),
      ));
  const speciesErrors = [
    ...new Set(
      [...myCalc, ...activeRivalCalc]
        .filter((entry) => entry.error)
        .map((entry) => entry.member.species),
    ),
  ];

  const importPasteFor = async (side: "mine" | "rival", text: string) => {
    setPasteErrors((current) => ({ ...current, [side]: null }));
    try {
      const team = await ipc.importShowdownText(text);
      if (side === "mine") {
        setMySide((current) => ({
          ...current,
          pastedTeam: team,
          source: "paste",
        }));
      } else {
        setRivalSide((current) => ({
          ...current,
          pastedTeam: team,
          source: "paste",
        }));
      }
    } catch (error) {
      setPasteErrors((current) => ({
        ...current,
        [side]: (error as Error).message,
      }));
    }
  };

  const swapSides = () => {
    setMySide(rivalSide);
    setRivalSide(mySide);
  };

  const sendToCoach = () => {
    if (!ready || !myTeam || !rivalTeam) return;
    const context = {
      myTeam,
      rival: rivalTeam,
      field: activeField,
      plan,
      matrix: myMembers.flatMap((member, row) =>
        activeRivalMembers.map((rival, col) => ({
          ours: member.species,
          theirs: rival.species,
          ...(activeMatrix[row]?.[col] ?? {}),
        })),
      ),
    };
    const prompt = [
      "Analiza este matchup del Laboratorio. El contexto ya está calculado: equipo propio, rival, campo, plan y matriz. No vuelvas a pedir estos datos; prioriza el plan de 4 + 2, los leads y los cambios defensivos.",
      "",
      "Contexto:",
      "```json",
      JSON.stringify(context, null, 2),
      "```",
    ].join("\n");
    setHandoff({ prompt, team: myTeam, rival: rivalTeam, createdAt: Date.now() });
    navigate("/coach");
  };

  const updateField = (patch: Partial<LabFieldState>) =>
    setField((current) => ({ ...current, ...patch }));

  const setterHint = (species: string[]) =>
    species.length
      ? t("lab.setter_hint", { species: species.join(", ") })
      : t("lab.no_setter");

  const screenHint = (species: string[], requiresSnow = false) =>
    requiresSnow && activeField.weather !== "Snow"
      ? t("lab.aurora_needs_snow")
      : setterHint(species);

  const pickOwner = (
    mine: string[],
    rival: string[],
    current: FieldOwner,
  ): FieldOwner => {
    if (mine.length > 0 && rival.length === 0) return "mine";
    if (rival.length > 0 && mine.length === 0) return "rival";
    return current;
  };

  const ownerLabel = (owner: FieldOwner) =>
    owner === "mine" ? t("lab.owner_mine") : t("lab.owner_rival");

  const weatherOptions: {
    value: "none" | LabWeather;
    label: string;
    disabled?: boolean;
  }[] = [
    { value: "none", label: t("lab.weather_none") },
    ...WEATHERS.map((weather) => ({
      value: weather,
      label: t(`lab.weather_${weather.toLowerCase()}`),
      disabled:
        setters.mine.weather[weather].length === 0 &&
        setters.rival.weather[weather].length === 0,
    })),
  ];

  const terrainOptions: {
    value: "none" | LabTerrain;
    label: string;
    disabled?: boolean;
  }[] = [
    { value: "none", label: t("lab.terrain_none") },
    ...TERRAINS.map((terrain) => ({
      value: terrain,
      label: t(`lab.terrain_${terrain.toLowerCase()}`),
      disabled:
        setters.mine.terrain[terrain].length === 0 &&
        setters.rival.terrain[terrain].length === 0,
    })),
  ];

  const bothWeather =
    activeField.weather !== null &&
    setters.mine.weather[activeField.weather].length > 0 &&
    setters.rival.weather[activeField.weather].length > 0;
  const bothTerrain =
    activeField.terrain !== null &&
    setters.mine.terrain[activeField.terrain].length > 0 &&
    setters.rival.terrain[activeField.terrain].length > 0;
  const bothTrickRoom =
    setters.mine.trickRoom.length > 0 && setters.rival.trickRoom.length > 0;
  const trickRoomSetters = [
    ...setters.mine.trickRoom,
    ...setters.rival.trickRoom,
  ];
  const gravitySetters = [...setters.mine.gravity, ...setters.rival.gravity];
  const auraSetters = {
    fairy: [...setters.mine.fairyAura, ...setters.rival.fairyAura],
    dark: [...setters.mine.darkAura, ...setters.rival.darkAura],
    break: [...setters.mine.auraBreak, ...setters.rival.auraBreak],
  };
  const ruinSetters = {
    beads: [...setters.mine.beadsOfRuin, ...setters.rival.beadsOfRuin],
    sword: [...setters.mine.swordOfRuin, ...setters.rival.swordOfRuin],
    tablets: [...setters.mine.tabletsOfRuin, ...setters.rival.tabletsOfRuin],
    vessel: [...setters.mine.vesselOfRuin, ...setters.rival.vesselOfRuin],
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

      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <TeamSourceCard
          number={1}
          title={t("lab.my_team")}
          hint={t("lab.my_team_hint")}
          state={mySide}
          onChange={setMySide}
          team={myTeam}
          teams={teams}
          topTeams={topTeams?.teams ?? []}
          topMeta={topTeams?.meta ?? null}
          officialTeams={officialTeams}
          officialLoading={officialLoading}
          pokedex={pokedex}
          regulationLabel={selectedRegulationLabel}
          season={selectedSeason}
          pasteError={pasteErrors.mine}
          onImportPaste={(text) => importPasteFor("mine", text)}
        />

        <div className="flex items-center justify-center gap-2 xl:flex-col">
          <span
            className="text-[10px] font-black tracking-[0.2em]"
            style={{ color: "var(--text-dim)" }}
          >
            {t("lab.vs")}
          </span>
          <button
            type="button"
            className="btn-ghost h-9 w-9 p-0"
            title={t("lab.swap_sides")}
            aria-label={t("lab.swap_sides")}
            onClick={swapSides}
          >
            <ArrowLeftRight size={14} />
          </button>
        </div>

        <TeamSourceCard
          number={2}
          title={t("lab.rival")}
          hint={t("lab.rival_hint")}
          state={rivalSide}
          onChange={setRivalSide}
          team={rivalTeam}
          teams={teams}
          topTeams={topTeams?.teams ?? []}
          topMeta={topTeams?.meta ?? null}
          officialTeams={officialTeams}
          officialLoading={officialLoading}
          pokedex={pokedex}
          regulationLabel={selectedRegulationLabel}
          season={selectedSeason}
          pasteError={pasteErrors.rival}
          onImportPaste={(text) => importPasteFor("rival", text)}
        />
      </div>

      <section className="card space-y-3">
        <div className="flex items-center gap-2">
          <span
            className="flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-black"
            style={{
              backgroundColor: "var(--accent-soft)",
              color: "var(--accent)",
            }}
          >
            3
          </span>
          <div>
            <h2 className="text-sm font-bold" style={{ color: "var(--text)" }}>
              {t("lab.field_context")}
            </h2>
            <p className="text-[10px]" style={{ color: "var(--text-dim)" }}>
              {t("lab.field_context_hint")}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          <div
            className="space-y-2 rounded-xl border p-3"
            style={{
              borderColor: "var(--border)",
              backgroundColor: "var(--bg-elev-strong)",
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold" style={{ color: "var(--text)" }}>
                {t("lab.my_side")}
              </h3>
              <span className="text-[9px]" style={{ color: "var(--text-dim)" }}>
                {myMembers.length}/6
              </span>
            </div>
            <ToggleSwitch
              checked={activeField.tailwindMine}
              disabled={setters.mine.tailwind.length === 0}
              onChange={(checked) => updateField({ tailwindMine: checked })}
              label={t("lab.tailwind")}
              hint={setterHint(setters.mine.tailwind)}
            />
            <ToggleSwitch
              checked={activeField.intimidateMine}
              disabled={setters.mine.intimidate.length === 0}
              onChange={(checked) => updateField({ intimidateMine: checked })}
              label={localize("ability", "Intimidate")}
              hint={t("lab.intimidate_hint")}
            />
            <ToggleSwitch
              checked={activeField.unburdenMine}
              disabled={setters.mine.unburden.length === 0}
              onChange={(checked) => updateField({ unburdenMine: checked })}
              label={t("lab.item_consumed")}
              hint={
                setters.mine.unburden.length
                  ? t("lab.unburden_hint", {
                      species: setters.mine.unburden.join(", "),
                    })
                  : t("lab.no_setter")
              }
            />
            <div
              className="border-t pt-2"
              style={{ borderColor: "var(--border)" }}
            >
              <p
                className="mb-1 text-[9px] font-semibold uppercase tracking-wide"
                style={{ color: "var(--text-dim)" }}
              >
                {t("lab.screens")}
              </p>
              <ToggleSwitch
                checked={activeField.reflectMine}
                disabled={setters.mine.reflect.length === 0}
                onChange={(checked) => updateField({ reflectMine: checked })}
                label={localize("move", "Reflect")}
                hint={screenHint(setters.mine.reflect)}
              />
              <ToggleSwitch
                checked={activeField.lightScreenMine}
                disabled={setters.mine.lightScreen.length === 0}
                onChange={(checked) =>
                  updateField({ lightScreenMine: checked })
                }
                label={localize("move", "Light Screen")}
                hint={screenHint(setters.mine.lightScreen)}
              />
              <ToggleSwitch
                checked={activeField.auroraVeilMine}
                disabled={
                  setters.mine.auroraVeil.length === 0 ||
                  activeField.weather !== "Snow"
                }
                onChange={(checked) =>
                  updateField({ auroraVeilMine: checked })
                }
                label={localize("move", "Aurora Veil")}
                hint={screenHint(setters.mine.auroraVeil, true)}
              />
            </div>
            <div
              className="border-t pt-2"
              style={{ borderColor: "var(--border)" }}
            >
              <p
                className="mb-1 text-[9px] font-semibold uppercase tracking-wide"
                style={{ color: "var(--text-dim)" }}
              >
                {t("lab.ally_context")}
              </p>
              <ToggleSwitch
                checked={activeField.helpingHandMine}
                disabled={setters.mine.helpingHand.length === 0}
                onChange={(checked) =>
                  updateField({ helpingHandMine: checked })
                }
                label={localize("move", "Helping Hand")}
                hint={t("lab.helping_hand_hint")}
              />
              <ToggleSwitch
                checked={activeField.friendGuardMine}
                disabled={setters.mine.friendGuard.length === 0}
                onChange={(checked) =>
                  updateField({ friendGuardMine: checked })
                }
                label={localize("ability", "Friend Guard")}
                hint={t("lab.friend_guard_hint")}
              />
            </div>
          </div>

          <div
            className="space-y-3 rounded-xl border p-3"
            style={{
              borderColor: "var(--border)",
              backgroundColor: "var(--bg-elev-strong)",
            }}
          >
            <h3 className="text-xs font-bold" style={{ color: "var(--text)" }}>
              {t("lab.shared_field")}
            </h3>
            <SegmentedControl
              label={t("lab.weather")}
              value={activeField.weather ?? "none"}
              options={weatherOptions}
              fullWidth
              onChange={(value) => {
                if (value === "none") {
                  updateField({ weather: null });
                  return;
                }
                updateField({
                  weather: value,
                  weatherOwner: pickOwner(
                    setters.mine.weather[value],
                    setters.rival.weather[value],
                    activeField.weatherOwner,
                  ),
                });
              }}
            />
            {activeField.weather && bothWeather && (
              <SegmentedControl
                label={t("lab.weather_owner")}
                value={activeField.weatherOwner}
                options={[
                  { value: "mine", label: t("lab.owner_mine") },
                  { value: "rival", label: t("lab.owner_rival") },
                ]}
                onChange={(owner: FieldOwner) =>
                  updateField({ weatherOwner: owner })
                }
              />
            )}
            {activeField.weather && !bothWeather && (
              <p className="text-[9.5px]" style={{ color: "var(--text-dim)" }}>
                {t("lab.setter_hint", {
                  species: [
                    ...setters.mine.weather[activeField.weather],
                    ...setters.rival.weather[activeField.weather],
                  ].join(", "),
                })}{" "}
                · {ownerLabel(activeField.weatherOwner)}
              </p>
            )}

            <SegmentedControl
              label={t("lab.terrain")}
              value={activeField.terrain ?? "none"}
              options={terrainOptions}
              fullWidth
              onChange={(value) => {
                if (value === "none") {
                  updateField({ terrain: null });
                  return;
                }
                updateField({
                  terrain: value,
                  terrainOwner: pickOwner(
                    setters.mine.terrain[value],
                    setters.rival.terrain[value],
                    activeField.terrainOwner,
                  ),
                });
              }}
            />
            {activeField.terrain && bothTerrain && (
              <SegmentedControl
                label={t("lab.terrain_owner")}
                value={activeField.terrainOwner}
                options={[
                  { value: "mine", label: t("lab.owner_mine") },
                  { value: "rival", label: t("lab.owner_rival") },
                ]}
                onChange={(owner: FieldOwner) =>
                  updateField({ terrainOwner: owner })
                }
              />
            )}
            {activeField.terrain && !bothTerrain && (
              <p className="text-[9.5px]" style={{ color: "var(--text-dim)" }}>
                {t("lab.setter_hint", {
                  species: [
                    ...setters.mine.terrain[activeField.terrain],
                    ...setters.rival.terrain[activeField.terrain],
                  ].join(", "),
                })}{" "}
                · {ownerLabel(activeField.terrainOwner)}
              </p>
            )}

            <ToggleSwitch
              checked={activeField.trickRoom}
              disabled={
                setters.mine.trickRoom.length === 0 &&
                setters.rival.trickRoom.length === 0
              }
              onChange={(checked) => updateField({ trickRoom: checked })}
              label={t("lab.trick_room")}
              hint={
                bothTrickRoom
                  ? t("lab.owner_hint")
                  : trickRoomSetters.length
                    ? `${setterHint(trickRoomSetters)} · ${ownerLabel(activeField.trickRoomOwner)}`
                    : t("lab.no_setter")
              }
            />
            {activeField.trickRoom && bothTrickRoom && (
              <SegmentedControl
                label={t("lab.trick_room_owner")}
                value={activeField.trickRoomOwner}
                options={[
                  { value: "mine", label: t("lab.owner_mine") },
                  { value: "rival", label: t("lab.owner_rival") },
                ]}
                onChange={(owner: FieldOwner) =>
                  updateField({ trickRoomOwner: owner })
                }
              />
            )}
          </div>

          <div
            className="space-y-2 rounded-xl border p-3"
            style={{
              borderColor: "var(--border)",
              backgroundColor: "var(--bg-elev-strong)",
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold" style={{ color: "var(--text)" }}>
                {t("lab.rival_side")}
              </h3>
              <span className="text-[9px]" style={{ color: "var(--text-dim)" }}>
                {activeRivalMembers.length}/6
              </span>
            </div>
            <ToggleSwitch
              checked={activeField.tailwindRival}
              disabled={setters.rival.tailwind.length === 0}
              onChange={(checked) => updateField({ tailwindRival: checked })}
              label={t("lab.tailwind")}
              hint={setterHint(setters.rival.tailwind)}
            />
            <ToggleSwitch
              checked={activeField.intimidateRival}
              disabled={setters.rival.intimidate.length === 0}
              onChange={(checked) => updateField({ intimidateRival: checked })}
              label={localize("ability", "Intimidate")}
              hint={t("lab.intimidate_hint")}
            />
            <ToggleSwitch
              checked={activeField.unburdenRival}
              disabled={setters.rival.unburden.length === 0}
              onChange={(checked) => updateField({ unburdenRival: checked })}
              label={t("lab.item_consumed")}
              hint={
                setters.rival.unburden.length
                  ? t("lab.unburden_hint", {
                      species: setters.rival.unburden.join(", "),
                    })
                  : t("lab.no_setter")
              }
            />
            <div
              className="border-t pt-2"
              style={{ borderColor: "var(--border)" }}
            >
              <p
                className="mb-1 text-[9px] font-semibold uppercase tracking-wide"
                style={{ color: "var(--text-dim)" }}
              >
                {t("lab.screens")}
              </p>
              <ToggleSwitch
                checked={activeField.reflectRival}
                disabled={setters.rival.reflect.length === 0}
                onChange={(checked) => updateField({ reflectRival: checked })}
                label={localize("move", "Reflect")}
                hint={screenHint(setters.rival.reflect)}
              />
              <ToggleSwitch
                checked={activeField.lightScreenRival}
                disabled={setters.rival.lightScreen.length === 0}
                onChange={(checked) =>
                  updateField({ lightScreenRival: checked })
                }
                label={localize("move", "Light Screen")}
                hint={screenHint(setters.rival.lightScreen)}
              />
              <ToggleSwitch
                checked={activeField.auroraVeilRival}
                disabled={
                  setters.rival.auroraVeil.length === 0 ||
                  activeField.weather !== "Snow"
                }
                onChange={(checked) =>
                  updateField({ auroraVeilRival: checked })
                }
                label={localize("move", "Aurora Veil")}
                hint={screenHint(setters.rival.auroraVeil, true)}
              />
            </div>
            <div
              className="border-t pt-2"
              style={{ borderColor: "var(--border)" }}
            >
              <p
                className="mb-1 text-[9px] font-semibold uppercase tracking-wide"
                style={{ color: "var(--text-dim)" }}
              >
                {t("lab.ally_context")}
              </p>
              <ToggleSwitch
                checked={activeField.helpingHandRival}
                disabled={setters.rival.helpingHand.length === 0}
                onChange={(checked) =>
                  updateField({ helpingHandRival: checked })
                }
                label={localize("move", "Helping Hand")}
                hint={t("lab.helping_hand_hint")}
              />
              <ToggleSwitch
                checked={activeField.friendGuardRival}
                disabled={setters.rival.friendGuard.length === 0}
                onChange={(checked) =>
                  updateField({ friendGuardRival: checked })
                }
                label={localize("ability", "Friend Guard")}
                hint={t("lab.friend_guard_hint")}
              />
            </div>
          </div>
        </div>

        <div
          className="space-y-2 border-t pt-3"
          style={{ borderColor: "var(--border)" }}
        >
          <div>
            <h3 className="text-xs font-bold" style={{ color: "var(--text)" }}>
              {t("lab.advanced_field")}
            </h3>
            <p className="text-[9.5px]" style={{ color: "var(--text-dim)" }}>
              {t("lab.advanced_field_hint")}
            </p>
          </div>
          <div className="grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2 xl:grid-cols-4">
            <ToggleSwitch
              checked={activeField.fairyAura}
              disabled={auraSetters.fairy.length === 0}
              onChange={(checked) => updateField({ fairyAura: checked })}
              label={localize("ability", "Fairy Aura")}
              hint={setterHint(auraSetters.fairy)}
            />
            <ToggleSwitch
              checked={activeField.darkAura}
              disabled={auraSetters.dark.length === 0}
              onChange={(checked) => updateField({ darkAura: checked })}
              label={localize("ability", "Dark Aura")}
              hint={setterHint(auraSetters.dark)}
            />
            <ToggleSwitch
              checked={activeField.auraBreak}
              disabled={auraSetters.break.length === 0}
              onChange={(checked) => updateField({ auraBreak: checked })}
              label={localize("ability", "Aura Break")}
              hint={setterHint(auraSetters.break)}
            />
            <ToggleSwitch
              checked={activeField.gravity}
              disabled={gravitySetters.length === 0}
              onChange={(checked) => updateField({ gravity: checked })}
              label={localize("move", "Gravity")}
              hint={setterHint(gravitySetters)}
            />
            <ToggleSwitch
              checked={activeField.beadsOfRuin}
              disabled={ruinSetters.beads.length === 0}
              onChange={(checked) => updateField({ beadsOfRuin: checked })}
              label={localize("ability", "Beads of Ruin")}
              hint={setterHint(ruinSetters.beads)}
            />
            <ToggleSwitch
              checked={activeField.swordOfRuin}
              disabled={ruinSetters.sword.length === 0}
              onChange={(checked) => updateField({ swordOfRuin: checked })}
              label={localize("ability", "Sword of Ruin")}
              hint={setterHint(ruinSetters.sword)}
            />
            <ToggleSwitch
              checked={activeField.tabletsOfRuin}
              disabled={ruinSetters.tablets.length === 0}
              onChange={(checked) => updateField({ tabletsOfRuin: checked })}
              label={localize("ability", "Tablets of Ruin")}
              hint={setterHint(ruinSetters.tablets)}
            />
            <ToggleSwitch
              checked={activeField.vesselOfRuin}
              disabled={ruinSetters.vessel.length === 0}
              onChange={(checked) => updateField({ vesselOfRuin: checked })}
              label={localize("ability", "Vessel of Ruin")}
              hint={setterHint(ruinSetters.vessel)}
            />
          </div>
        </div>

        <div
          className="flex flex-wrap items-start gap-x-6 gap-y-3 border-t pt-3"
          style={{ borderColor: "var(--border)" }}
        >
          <SegmentedControl
            label={t("lab.damage_mode")}
            value={activeField.damageMode}
            options={[
              { value: "max", label: t("lab.damage_max") },
              { value: "average", label: t("lab.damage_average") },
            ]}
            onChange={(mode) => updateField({ damageMode: mode })}
          />
          <ToggleSwitch
            checked={activeField.crit}
            onChange={(checked) => updateField({ crit: checked })}
            label={t("lab.crit")}
            hint={t("lab.crit_hint")}
            className="max-w-sm"
          />
        </div>
        <p className="text-[10px]" style={{ color: "var(--text-dim)" }}>
          {activeField.crit ? t("lab.crit_on_hint") : t("lab.damage_hint")}
        </p>
        {cleared.length > 0 && (
          <div
            className="flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[10px]"
            style={{
              borderColor: "color-mix(in srgb, var(--warning) 40%, var(--border))",
              color: "var(--warning)",
            }}
          >
            <AlertTriangle size={12} className="shrink-0" />
            {t("lab.cleared_field")}
          </div>
        )}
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
          {noMoves && (
            <div
              className="flex items-start gap-2 rounded-lg border px-3 py-2 text-xs"
              style={{ borderColor: "var(--warning)", color: "var(--warning)" }}
            >
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              {t("lab.matrix_no_moves")}
            </div>
          )}
          {speciesErrors.length > 0 && (
            <div
              className="flex items-start gap-2 rounded-lg border px-3 py-2 text-xs"
              style={{
                borderColor: "color-mix(in srgb, var(--danger) 45%, var(--border))",
                color: "var(--danger)",
              }}
            >
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              {t("lab.matrix_no_calc", {
                species: speciesErrors.join(", "),
              })}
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
                      <span className="block truncate text-[9px]" style={{ color: lead ? "var(--accent)" : "var(--text-dim)" }}>
                        {lead
                          ? `${t("lab.lead")} · ${localize("item", member?.item) || "—"}`
                          : localize("item", member?.item) || "—"}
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

          <MatchupMatrix
            ours={myMembers}
            theirs={activeRivalMembers}
            matrix={activeMatrix}
          />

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
                          {cell.out === null
                            ? "—"
                            : cell.outState === "immune"
                              ? `0× ${t("lab.immune")}`
                              : `${cell.out.toFixed(0)}%`}
                          {" · "}
                          {localize("move", cell.outMove) || "—"}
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
            <button type="button" className="btn-ghost h-9 text-xs" onClick={sendToCoach}>
              {t("lab.analyze_coach")}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function MatchupMatrix({
  ours,
  theirs,
  matrix,
}: {
  ours: TeamMember[];
  theirs: TeamMember[];
  matrix: Cell[][];
}) {
  const { t } = useTranslation();
  const localize = useLocalize();

  const formatDamage = (value: number | null, state: DamageState) => {
    if (value === null) return "—";
    if (state === "immune") return "0×";
    if (value > 0 && value < 1) return "<1%";
    return `${value.toFixed(0)}%`;
  };

  const stateText = (state: DamageState, move: string | null) => {
    if (state === "immune") return t("lab.immune");
    if (state === "no-moves") return t("lab.no_moves");
    if (state === "no-damage") return t("lab.no_damage_moves");
    if (state === "unknown") return t("lab.calc_unknown");
    return localize("move", move) || "—";
  };

  return (
    <section className="card space-y-3 p-0">
      <div className="flex flex-wrap items-end justify-between gap-3 px-4 pt-4">
        <div>
          <h2 className="text-sm font-semibold" style={{ color: "var(--text)" }}>
            {t("lab.matrix_title")}
          </h2>
          <p className="mt-0.5 text-[10px]" style={{ color: "var(--text-dim)" }}>
            {t("lab.matrix_hint")}
          </p>
        </div>
        <div className="flex flex-wrap gap-3 text-[9px]" style={{ color: "var(--text-dim)" }}>
          <span className="inline-flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: "var(--success)" }} />
            {t("lab.we_win")}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: "var(--danger)" }} />
            {t("lab.they_win")}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: "var(--warning)" }} />
            {t("lab.neutral")}
          </span>
          <span>{t("lab.matrix_states_hint")}</span>
        </div>
      </div>

      <div className="overflow-x-auto px-4 pb-4">
        <table className="w-full min-w-[46rem] border-separate border-spacing-0 text-left text-[10px]">
          <thead>
            <tr style={{ color: "var(--text-dim)" }}>
              <th
                className="sticky left-0 z-10 border-b px-2 py-2 font-medium"
                style={{ backgroundColor: "var(--bg-elev)", borderColor: "var(--border)" }}
              >
                {t("lab.ours_theirs")}
              </th>
              {theirs.map((member) => (
                <th
                  key={member.species}
                  className="border-b px-1 py-2 text-center font-medium"
                  style={{ borderColor: "var(--border)" }}
                >
                  <span className="flex flex-col items-center gap-0.5">
                    <PokemonSprite
                      url={showdownSpriteFor(member.species)}
                      name={member.species}
                      size={26}
                    />
                    <span className="max-w-[5.5rem] truncate">{member.species}</span>
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ours.map((member, row) => (
              <tr key={member.species}>
                <th
                  className="sticky left-0 z-10 border-b px-2 py-1.5 text-left font-medium"
                  style={{
                    backgroundColor: "var(--bg-elev)",
                    borderColor: "var(--border)",
                    color: "var(--text)",
                  }}
                >
                  <span className="flex items-center gap-1.5">
                    <PokemonSprite
                      url={showdownSpriteFor(member.species)}
                      name={member.species}
                      size={24}
                    />
                    <span className="max-w-[6rem] truncate">{member.species}</span>
                  </span>
                </th>
                {theirs.map((rival, col) => {
                  const cell = matrix[row]?.[col];
                  if (!cell) {
                    return (
                      <td
                        key={rival.species}
                        className="border-b"
                        style={{ borderColor: "var(--border)" }}
                      />
                    );
                  }
                  const known =
                    cell.out !== null && cell.incoming !== null;
                  const compare = known
                    ? cell.out! > cell.incoming!
                      ? "win"
                      : cell.out! < cell.incoming!
                        ? "lose"
                        : "tie"
                    : null;
                  const tone =
                    compare === "win"
                      ? "var(--success)"
                      : compare === "lose"
                        ? "var(--danger)"
                        : compare === "tie"
                          ? "var(--warning)"
                          : "var(--text-dim)";
                  const background =
                    compare === "win"
                      ? "color-mix(in srgb, var(--success) 9%, transparent)"
                      : compare === "lose"
                        ? "color-mix(in srgb, var(--danger) 8%, transparent)"
                        : "color-mix(in srgb, var(--bg-elev-strong) 70%, transparent)";
                  const outLabel = stateText(cell.outState, cell.outMove);
                  const inLabel = stateText(
                    cell.incomingState,
                    cell.incomingMove,
                  );
                  const ko = koLabel(cell.out);
                  return (
                    <td
                      key={rival.species}
                      className="border-b p-1"
                      style={{ borderColor: "var(--border)" }}
                    >
                      <div
                        className="rounded-lg border px-1.5 py-1 text-center"
                        title={`${outLabel} (${formatDamage(cell.out, cell.outState)}) · ${inLabel} (${formatDamage(cell.incoming, cell.incomingState)})${ko ? ` · ${ko}` : ""}`}
                        style={{
                          borderColor:
                            compare === "win"
                              ? "color-mix(in srgb, var(--success) 35%, var(--border))"
                              : compare === "lose"
                                ? "color-mix(in srgb, var(--danger) 35%, var(--border))"
                                : "var(--border)",
                          backgroundColor: background,
                        }}
                      >
                        <div className="flex items-baseline justify-center gap-1 tabular-nums">
                          <span className="text-[12px] font-bold" style={{ color: tone }}>
                            {formatDamage(cell.out, cell.outState)}
                          </span>
                          <span className="text-[9px]" style={{ color: "var(--text-dim)" }}>
                            / {formatDamage(cell.incoming, cell.incomingState)}
                          </span>
                        </div>
                        <div
                          className="mt-0.5 flex items-center justify-center gap-0.5 text-[8.5px]"
                          style={{
                            color:
                              cell.order === "first"
                                ? "var(--success)"
                                : cell.order === "second"
                                  ? "var(--danger)"
                                  : "var(--warning)",
                          }}
                        >
                          {cell.order === "first" ? (
                            <ArrowRight size={8} />
                          ) : cell.order === "second" ? (
                            <ArrowLeft size={8} />
                          ) : (
                            "="
                          )}
                          <span className="max-w-[5.5rem] truncate">
                            {outLabel}
                            {ko && cell.outState === "ok" ? ` · ${ko}` : ""}
                          </span>
                        </div>
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
