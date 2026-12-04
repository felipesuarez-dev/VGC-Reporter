import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Bot,
  Check,
  ClipboardCopy,
  FlaskConical,
  ListChecks,
} from "lucide-react";
import type { TopTeam } from "../../lib/types";
import { ipc } from "../../lib/ipc";
import { queryKeys } from "../../lib/queryKeys";
import { useDashboardStore } from "../../stores/dashboardStore";
import { useTeamBuilder } from "../../stores/teamBuilderStore";
import { useCoachHandoffStore } from "../../stores/coachHandoffStore";
import {
  computeMissingFields,
  topTeamToDraft,
} from "../../lib/teamFromTopTeam";

interface Props {
  team: TopTeam;
  onNavigate?: () => void;
  compact?: boolean;
}

/**
 * One action row for every source team: Showdown paste, app JSON, Builder,
 * Lab and Coach. The Coach button is disabled without an API key, and the
 * handoff only pre-fills the composer (it never sends by itself).
 */
export function TeamActions({ team, onNavigate, compact = false }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const format = useDashboardStore((state) => state.format);
  const setPendingImport = useTeamBuilder((state) => state.setPendingImport);
  const setPendingImportMissing = useTeamBuilder(
    (state) => state.setPendingImportMissing,
  );
  const setHandoff = useCoachHandoffStore((state) => state.setHandoff);
  const [copied, setCopied] = useState<"showdown" | "json" | null>(null);
  const coachStatus = useQuery({
    queryKey: queryKeys.coach.status,
    queryFn: () => ipc.coachStatus(),
    staleTime: 60_000,
  });

  const draft = () => topTeamToDraft(team, format);
  const canCoach = coachStatus.data?.has_key === true;
  const buttonClass = compact
    ? "flex h-7 w-7 items-center justify-center rounded-md border transition-colors hover:bg-[var(--bg-elev-strong)]"
    : "btn-ghost flex h-8 items-center gap-1 text-[10px]";

  const go = (path: string, state?: unknown) => {
    onNavigate?.();
    navigate(path, state ? { state } : undefined);
  };

  const openBuilder = () => {
    const next = draft();
    setPendingImport(next);
    setPendingImportMissing(computeMissingFields(next, t));
    go("/team-builder");
  };

  const copyShowdown = async () => {
    const text = await ipc.exportTeamToShowdown(draft());
    await navigator.clipboard.writeText(text);
    setCopied("showdown");
    window.setTimeout(() => setCopied(null), 1600);
  };

  const copyJson = async () => {
    await navigator.clipboard.writeText(JSON.stringify(draft(), null, 2));
    setCopied("json");
    window.setTimeout(() => setCopied(null), 1600);
  };

  const openLab = async () => {
    const next = draft();
    const paste = await ipc.exportTeamToShowdown(next);
    go("/lab", { importedTeam: next, paste, side: "mine" });
  };

  const analyze = () => {
    if (!canCoach) return;
    const next = draft();
    const prompt = [
      "Analiza este equipo de torneo para VGC Champions.",
      "Dame plan de juego, leads, matchups, cambios defensivos y cómo pilotearlo.",
      "No inventes datos que no estén en el set.",
      "",
      `Torneo: ${team.tournament}` +
        (team.player ? ` · ${team.player}` : "") +
        (team.placing != null ? ` · #${team.placing}` : ""),
      "Equipo:",
      "```json",
      JSON.stringify(next, null, 2),
      "```",
    ].join("\n");
    setHandoff({ prompt, team: next, rival: null, createdAt: Date.now() });
    go("/coach");
  };

  const action = (
    key: string,
    label: string,
    icon: React.ReactNode,
    onClick: () => void,
    disabled = false,
    title?: string,
  ) => (
    <button
      key={key}
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title ?? label}
      aria-label={label}
      className={`${buttonClass} ${disabled ? "cursor-not-allowed opacity-40" : ""}`}
      style={{
        borderColor: "var(--border)",
        color: "var(--text-muted)",
      }}
    >
      {icon}
      {!compact && <span>{label}</span>}
    </button>
  );

  return (
    <div className="flex flex-wrap items-center gap-1">
      {action(
        "builder",
        t("top_teams.copy_to_builder"),
        <ListChecks size={13} />,
        openBuilder,
      )}
      {action(
        "showdown",
        t("team_builder.copy_showdown"),
        copied === "showdown" ? <Check size={13} /> : <ClipboardCopy size={13} />,
        () => void copyShowdown(),
      )}
      {action(
        "json",
        t("top_teams.copy_json"),
        copied === "json" ? <Check size={13} /> : <ClipboardCopy size={13} />,
        () => void copyJson(),
      )}
      {action(
        "lab",
        t("top_teams.open_lab"),
        <FlaskConical size={13} />,
        () => void openLab(),
      )}
      {action(
        "coach",
        t("top_teams.analyze_coach"),
        <Bot size={13} />,
        analyze,
        !canCoach,
        canCoach ? t("top_teams.analyze_coach") : t("top_teams.coach_disabled"),
      )}
    </div>
  );
}
