import { useEffect, useMemo, useRef, useState } from "react";
import { GamePlanNotes } from "../components/team/GamePlanNotes";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ClipboardCopy,
  ClipboardPaste,
  LockKeyhole,
  LockKeyholeOpen,
  MessageSquareText,
  Save,
  X,
} from "lucide-react";
import { ipc, AppError } from "../lib/ipc";
import { queryKeys } from "../lib/queryKeys";
import type { BuildMode, Format, Violation } from "../lib/types";
import { canonicalSpeciesId, isAllowedName } from "../lib/types";
import { evsToStatPoints, statPointsToEvs } from "../lib/champions";
import {
  fallbackFormatLabel,
  fallbackFormatOptions,
  regulationLabel,
} from "../lib/regulations";
import { useRegulationCatalog } from "../hooks/useRegulationCatalog";
import { useTeamBuilder } from "../stores/teamBuilderStore";
import { useCoachHandoffStore } from "../stores/coachHandoffStore";
import { useUiStore } from "../stores/uiStore";
import { initialStatLocks, toggleAllLocks, toggleLock } from "../lib/statLocks";
import { TeamMemberForm } from "../components/team/TeamMemberForm";
import { ImportCompletionModal } from "../components/team/ImportCompletionModal";
import { ValidationModal } from "../components/team/ValidationModal";
import {
  TeamAuditPanel,
  TeamCoveragePanel,
  TeamLegalityPanel,
  TeamPlanPanel,
  TeamSpeedPanel,
} from "../components/team/TeamAnalysis";

type BuilderTab =
  | "team"
  | "audit"
  | "plan"
  | "coverage"
  | "speed"
  | "legality";

const BUILDER_TABS: { id: BuilderTab; labelKey: string }[] = [
  { id: "team", labelKey: "team_builder.tab_team" },
  { id: "audit", labelKey: "team_builder.tab_audit" },
  { id: "plan", labelKey: "team_builder.tab_plan" },
  { id: "coverage", labelKey: "team_builder.tab_coverage" },
  { id: "speed", labelKey: "team_builder.tab_speed" },
  { id: "legality", labelKey: "team_builder.tab_legality" },
];

export function TeamBuilder() {
  const { id } = useParams();
  const teamId = id ? Number(id) : null;
  const { t } = useTranslation();
  const [tab, setTab] = useState<BuilderTab>("team");
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { team, setTeam, setName, setNotes, setMember, reset } =
    useTeamBuilder();
  const [status, setStatus] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const [violations, setViolations] = useState<Violation[] | null>(null);
  const [importMissing, setImportMissing] = useState<string[] | null>(null);
  const { options: regulationOptions, active: activeRegulation } =
    useRegulationCatalog();
  const formatOptions = useMemo(() => {
    const options =
      regulationOptions.length > 0
        ? regulationOptions
        : fallbackFormatOptions(t);
    if (options.some((option) => option.value === team.format)) return options;
    // A loaded or imported team can carry a format the live catalog no longer
    // lists. Keep it visible instead of silently rendering an empty select.
    const label =
      activeRegulation?.id === team.format
        ? regulationLabel(t, activeRegulation)
        : fallbackFormatLabel(t, team.format);
    return [...options, { value: team.format, label }];
  }, [regulationOptions, team.format, activeRegulation, t]);

  const setHandoff = useCoachHandoffStore((s) => s.setHandoff);
  // Stat locks guard against moving a slider while scrolling on mobile.
  const statLockMode = useUiStore((s) => s.statLockMode);
  const setStatLocksRemembered = useUiStore((s) => s.setStatLocksRemembered);
  const [locks, setLocks] = useState<boolean[]>(() =>
    initialStatLocks(statLockMode, useUiStore.getState().statLocksRemembered),
  );
  const allLocked = locks.every(Boolean);
  const updateLocks = (next: boolean[]) => {
    setLocks(next);
    if (statLockMode === "remember") setStatLocksRemembered(next);
  };
  // The Coach reads the team in construction (its default selection), so the
  // handoff only writes the request; the user reviews it before sending.
  const analyzeWithCoach = () => {
    const format = formatOptions.find((option) => option.value === team.format)?.label ?? team.format;
    const prompt = t("team_builder.coach_prompt", { name: team.name.trim() || t("coach.team_draft"), format });
    setHandoff({ prompt, team, rival: null, createdAt: Date.now() });
    navigate("/coach");
  };

  const switchMode = (mode: BuildMode) => {
    if (mode === team.build_mode) return;
    const members = team.members.map((member) =>
      mode === "champions"
        ? {
            ...member,
            level: 50,
            stat_points: evsToStatPoints(member.evs),
          }
        : {
            ...member,
            evs: statPointsToEvs(member.stat_points),
          },
    );
    setTeam({ ...team, build_mode: mode, members });
  };
  // A blank, untouched team follows the live active regulation. Picking a
  // format (or importing/loading a team) stops the automatic follow so the
  // catalog never overwrites a deliberate choice.
  const formatTouchedRef = useRef(false);

  const { data: pokedexAll = [] } = useQuery({
    queryKey: queryKeys.pokedex.all,
    queryFn: () => ipc.listPokemon(),
  });

  const { data: itemsAll = [] } = useQuery({
    queryKey: queryKeys.items.all,
    queryFn: () => ipc.listItems(),
    staleTime: Infinity,
    gcTime: 24 * 60 * 60 * 1000,
  });

  const { data: movesAll = [] } = useQuery({
    queryKey: queryKeys.moves.all,
    queryFn: () => ipc.listMoves(),
    staleTime: Infinity,
    gcTime: 24 * 60 * 60 * 1000,
  });

  const { data: allowedSpeciesList = [] } = useQuery({
    queryKey: queryKeys.allowedSpecies(team.format),
    queryFn: () => ipc.getAllowedSpecies(team.format),
    staleTime: Infinity,
  });
  const { data: allowedItemsList = [] } = useQuery({
    queryKey: queryKeys.allowedItems(team.format),
    queryFn: () => ipc.getAllowedItems(team.format),
    staleTime: Infinity,
  });
  const { data: allowedMovesList = [] } = useQuery({
    queryKey: queryKeys.allowedMoves(team.format),
    queryFn: () => ipc.getAllowedMoves(team.format),
    staleTime: Infinity,
  });

  const legality = useQuery({
    queryKey: ["validate-team", team.format, team.name, team.members],
    queryFn: () => ipc.validateTeam(team, team.format),
    enabled: tab === "legality",
  });

  const allowedSpeciesKeys = useMemo(
    () => new Set(allowedSpeciesList.map((s) => canonicalSpeciesId(s))),
    [allowedSpeciesList],
  );
  const allowedItemsKeys = useMemo(
    () => new Set(allowedItemsList.map((s) => canonicalSpeciesId(s))),
    [allowedItemsList],
  );
  const allowedMovesKeys = useMemo(
    () => new Set(allowedMovesList.map((s) => canonicalSpeciesId(s))),
    [allowedMovesList],
  );

  const pokedex = useMemo(
    () => pokedexAll.filter((p) => isAllowedName(p.name, allowedSpeciesKeys)),
    [pokedexAll, allowedSpeciesKeys],
  );
  const items = useMemo(
    () => itemsAll.filter((it) => isAllowedName(it, allowedItemsKeys)),
    [itemsAll, allowedItemsKeys],
  );
  const moves = useMemo(
    () => movesAll.filter((mv) => isAllowedName(mv, allowedMovesKeys)),
    [movesAll, allowedMovesKeys],
  );

  const { data: loaded } = useQuery({
    queryKey: queryKeys.teams.detail(teamId ?? -1),
    queryFn: () => ipc.getTeam(teamId as number),
    enabled: teamId !== null,
  });

  useEffect(() => {
    if (teamId !== null && loaded) setTeam(loaded);
  }, [teamId, loaded, setTeam]);

  useEffect(() => {
    if (teamId === null) formatTouchedRef.current = false;
  }, [teamId]);

  useEffect(() => {
    if (teamId !== null || !activeRegulation || formatTouchedRef.current) return;
    const blank = team.members.every((member) => !member.species);
    if (blank && team.format !== activeRegulation.id) {
      setTeam({ ...team, format: activeRegulation.id });
    }
  }, [teamId, activeRegulation, team, setTeam]);

  // StrictMode dev-mode runs mount effects as setup → cleanup → setup. Without
  // this latch the second setup saw pendingImport already cleared and called
  // reset(), wiping the just-applied draft. The ref persists across the double
  // setup within the same instance, so the import runs exactly once per mount.
  const importConsumedRef = useRef(false);
  useEffect(() => {
    if (teamId !== null) {
      // Re-arm the latch when leaving the new-team route. Without this, a
      // later "Nuevo equipo" kept the previously loaded team (often Classic).
      importConsumedRef.current = false;
      return;
    }
    if (importConsumedRef.current) return;
    importConsumedRef.current = true;
    const state = useTeamBuilder.getState();
    if (state.pendingImport) {
      setTeam(state.pendingImport);
      state.clearPendingImport();
      const missing = state.consumePendingImportMissing();
      if (missing.length > 0) setImportMissing(missing);
    } else {
      reset();
    }
  }, [teamId, setTeam, reset]);

  const save = async () => {
    try {
      setStatus(null);
      const issues = await ipc.validateTeam(team, team.format);
      if (issues.length > 0) {
        setViolations(issues);
        return;
      }
      setViolations(null);
      const newId = await ipc.saveTeam(team);
      await qc.invalidateQueries({ queryKey: queryKeys.teams.list });
      setStatus(t("team_builder.saved"));
      if (teamId === null) navigate(`/team-builder/${newId}`);
    } catch (e) {
      setStatus(e instanceof AppError ? e.message : String(e));
    }
  };

  const handleImport = async () => {
    try {
      setImportError(null);
      const imported = await ipc.importShowdownText(importText);
      imported.name = team.name || imported.name;
      imported.notes = team.notes;
      formatTouchedRef.current = true;
      setTeam(imported);
      setImportOpen(false);
      setImportText("");
      setStatus(t("team_builder.imported"));
    } catch (e) {
      setImportError(
        e instanceof AppError ? e.message : t("team_builder.import_failed"),
      );
    }
  };

  const handleCopyShowdown = async () => {
    try {
      const text = await ipc.exportTeamToShowdown(team);
      await navigator.clipboard.writeText(text);
      setStatus(t("team_builder.copied"));
    } catch (e) {
      setStatus(e instanceof AppError ? e.message : String(e));
    }
  };

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">{t("team_builder.title")}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn-ghost" onClick={() => setImportOpen(true)}>
            <ClipboardPaste size={14} className="mr-1" />
            {t("team_builder.import_showdown")}
          </button>
          <button className="btn-ghost" onClick={handleCopyShowdown}>
            <ClipboardCopy size={14} className="mr-1" />
            {t("team_builder.copy_showdown")}
          </button>
          <button
            className="btn-ghost"
            onClick={analyzeWithCoach}
            disabled={!team.members.some((member) => member.species.trim())}
          >
            <MessageSquareText size={14} className="mr-1" />
            {t("team_builder.analyze_coach")}
          </button>
          <button className="btn-primary" onClick={save} disabled={!team.name.trim()}>
            <Save size={14} className="mr-1" />
            {t("common.save")}
          </button>
        </div>
      </header>

      <div
        role="tablist"
        aria-label={t("team_builder.mode")}
        className="inline-flex rounded-xl border p-1"
        style={{ borderColor: "var(--border)", backgroundColor: "var(--bg-elev)" }}
      >
        {(
          [
            ["champions", t("team_builder.champions")],
            ["classic", t("team_builder.classic")],
          ] as const
        ).map(([mode, label]) => (
          <button
            key={mode}
            type="button"
            role="tab"
            aria-selected={team.build_mode === mode}
            onClick={() => switchMode(mode)}
            className="rounded-lg px-3 py-1.5 text-xs font-medium transition-colors"
            style={{
              backgroundColor:
                team.build_mode === mode ? "var(--accent-soft)" : "transparent",
              color:
                team.build_mode === mode ? "var(--accent)" : "var(--text-muted)",
            }}
          >
            {label}
          </button>
        ))}
      </div>

      <p className="text-[11px]" style={{ color: "var(--text-dim)" }}>
        {team.build_mode === "champions"
          ? t("team_builder.champions_hint")
          : t("team_builder.classic_hint")}
      </p>

      <div
        role="tablist"
        aria-label={t("team_builder.tabs")}
        className="inline-flex max-w-full flex-wrap rounded-xl border p-1"
        style={{ borderColor: "var(--border)", backgroundColor: "var(--bg-elev)" }}
      >
        {BUILDER_TABS.map((entry) => (
          <button
            key={entry.id}
            type="button"
            role="tab"
            aria-selected={tab === entry.id}
            onClick={() => setTab(entry.id)}
            className="whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors"
            style={{
              backgroundColor:
                tab === entry.id ? "var(--accent-soft)" : "transparent",
              color:
                tab === entry.id ? "var(--accent)" : "var(--text-muted)",
            }}
          >
            {t(entry.labelKey)}
          </button>
        ))}
      </div>

      <div className="card grid grid-cols-1 gap-3 md:grid-cols-2">
        <div>
          <label className="label">{t("team_builder.team_name")}</label>
          <input
            className="input mt-1"
            value={team.name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div>
          <label className="label">{t("team_builder.regulation")}</label>
          <select
            className="input mt-1"
            value={team.format}
            onChange={(e) => {
              formatTouchedRef.current = true;
              setTeam({ ...team, format: e.target.value as Format });
            }}
          >
            {formatOptions.map((f) => (
              <option key={f.value} value={f.value} disabled={f.disabled}>
                {f.label}
              </option>
            ))}
          </select>
          <p className="mt-1 text-[10px]" style={{ color: "var(--text-dim)" }}>
            {activeRegulation && (
              <span style={{ color: "var(--accent)" }}>
                {t("team_builder.active_now", {
                  regulation: regulationLabel(t, activeRegulation),
                })}
                {" · "}
              </span>
            )}
            {t("team_builder.regulation_hint")}
          </p>
        </div>
      </div>

      {status && <div className="card text-xs text-brand-300">{status}</div>}

      {tab === "team" && statLockMode !== "off" && (
        <div className="flex items-center justify-end gap-2">
          <span className="text-[10px]" style={{ color: "var(--text-dim)" }}>
            {allLocked
              ? t("team_builder.stats_all_locked")
              : t("team_builder.stats_unlocked_count", { count: locks.filter((value) => !value).length })}
          </span>
          <button
            type="button"
            onClick={() => updateLocks(toggleAllLocks(locks))}
            className="flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs"
            style={{
              borderColor: allLocked ? "var(--border)" : "color-mix(in srgb, var(--accent) 55%, var(--border))",
              backgroundColor: allLocked ? "transparent" : "var(--accent-soft)",
              color: allLocked ? "var(--text-muted)" : "var(--accent)",
            }}
            title={allLocked ? t("team_builder.stats_unlock_all_hint") : t("team_builder.stats_lock_all_hint")}
            aria-label={allLocked ? t("team_builder.stats_unlock_all") : t("team_builder.stats_lock_all")}
            data-testid="stat-lock-all"
          >
            {allLocked ? <LockKeyhole size={14} /> : <LockKeyholeOpen size={14} />}
            {allLocked ? t("team_builder.stats_unlock_all") : t("team_builder.stats_lock_all")}
          </button>
        </div>
      )}

      {tab === "team" && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {team.members.map((m, i) => (
            <TeamMemberForm
              key={i}
              slot={i}
              value={m}
              pokedex={pokedex}
              items={items}
              moves={moves}
              mode={team.build_mode}
              onChange={(next) => setMember(i, next)}
              locked={statLockMode !== "off" && locks[i]}
              onToggleLock={statLockMode === "off" ? undefined : () => updateLocks(toggleLock(locks, i))}
            />
          ))}
        </div>
      )}

      {tab === "audit" && <TeamAuditPanel team={team} pokedex={pokedexAll} />}
      {tab === "plan" && (
        <div className="space-y-3">
          <GamePlanNotes value={team.notes ?? ""} onChange={setNotes} />
          <TeamPlanPanel team={team} pokedex={pokedexAll} />
        </div>
      )}
      {tab === "coverage" && <TeamCoveragePanel team={team} pokedex={pokedexAll} />}
      {tab === "speed" && <TeamSpeedPanel team={team} pokedex={pokedexAll} />}
      {tab === "legality" && (
        <TeamLegalityPanel
          violations={legality.data ?? []}
          loading={legality.isLoading || legality.isFetching}
        />
      )}


      <ImportCompletionModal
        open={importMissing !== null}
        missing={importMissing ?? []}
        onClose={() => setImportMissing(null)}
      />

      <ValidationModal
        open={violations !== null && violations.length > 0}
        violations={violations ?? []}
        onClose={() => setViolations(null)}
      />

      {importOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={() => setImportOpen(false)}
        >
          <div
            className="card w-full max-w-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-semibold" style={{ color: "var(--text)" }}>
                {t("team_builder.import_showdown")}
              </h2>
              <button
                className="btn-ghost"
                onClick={() => setImportOpen(false)}
                aria-label="close"
              >
                <X size={14} />
              </button>
            </div>
            <textarea
              className="input h-64 w-full font-mono text-xs"
              placeholder={t("team_builder.paste_here")}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
            />
            {importError && (
              <p className="mt-2 text-xs text-red-400">{importError}</p>
            )}
            <div className="mt-3 flex justify-end gap-2">
              <button className="btn-ghost" onClick={() => setImportOpen(false)}>
                {t("common.cancel")}
              </button>
              <button
                className="btn-primary"
                onClick={handleImport}
                disabled={!importText.trim()}
              >
                {t("team_builder.import")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
