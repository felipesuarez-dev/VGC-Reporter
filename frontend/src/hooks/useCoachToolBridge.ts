import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { listen } from "@tauri-apps/api/event";
import { ipc } from "../lib/ipc";
import { queryKeys } from "../lib/queryKeys";
import { runCoachTool, type CoachToolDeps } from "../lib/coach/tools";
import { activeRegulation } from "../lib/regulations";
import type { CoachStep, CoachToolCall, Format } from "../lib/types";
import { useCoachToolStore } from "../stores/coachToolStore";
import { useDashboardStore } from "../stores/dashboardStore";
import { useTeamBuilder } from "../stores/teamBuilderStore";
import i18n from "../i18n";

const DAY = 24 * 60 * 60 * 1000;

function toolDetail(args: Record<string, unknown>): string | undefined {
  if (typeof args.species === "string") return args.species;
  if (Array.isArray(args.species)) return args.species.join(", ");
  if (typeof args.format === "string") return args.format;
  if (typeof args.id === "string" || typeof args.id === "number") return String(args.id);
  return undefined;
}

/**
 * Runs the Coach's frontend tools for the whole app, mounted once in the
 * shell. On the Coach page alone, leaving the page mid-answer left the
 * backend waiting 90 s for a result nobody would send.
 */
export function useCoachToolBridge() {
  const qc = useQueryClient();

  useEffect(() => {
    const deps: CoachToolDeps = {
      pokedex: () =>
        qc.fetchQuery({ queryKey: queryKeys.pokedex.all, queryFn: ipc.listPokemon, staleTime: DAY }),
      language: () => i18n.language,
      label: (kind, value) =>
        i18n.t(kind === "nature" ? `natures.${value}` : `types.${value}`, { defaultValue: value }),
      text: (key) => i18n.t(`coach.game_plan.${key}`),
      translations: () =>
        qc
          .fetchQuery({
            queryKey: queryKeys.translationTable(),
            queryFn: ipc.getTranslationTable,
            staleTime: DAY,
          })
          .catch(() => undefined),
      megaStones: () =>
        qc.fetchQuery({ queryKey: queryKeys.megaStones, queryFn: ipc.listMegaStones, staleTime: DAY }),
      meta: async (format) =>
        (
          await qc.fetchQuery({
            queryKey: queryKeys.meta(format as Format),
            queryFn: () => ipc.getMetaStats(format as Format),
            staleTime: 5 * 60 * 1000,
          })
        ).pokemon,
      activeFormat: async () => {
        const regulations = await qc
          .fetchQuery({ queryKey: queryKeys.regulations, queryFn: ipc.getRegulations, staleTime: 60_000 })
          .catch(() => []);
        return activeRegulation(regulations)?.id ?? useDashboardStore.getState().format;
      },
      draft: {
        get: () => useTeamBuilder.getState().team,
        set: (team) => useTeamBuilder.getState().setTeam(team),
      },
      validateTeam: (team) => ipc.validateTeam(team, team.format),
    };

    // Tool calls do not carry their conversation; the step events do.
    let lastConversationId: string | null = null;

    const handle = async (tool: CoachToolCall) => {
      let args: Record<string, unknown> = {};
      try {
        args = JSON.parse(tool.arguments || "{}");
      } catch {
        args = {};
      }
      const store = useCoachToolStore.getState();
      store.upsert({ id: tool.id, name: tool.name, detail: toolDetail(args), status: "running" });
      const result = await runCoachTool(tool.name, tool.arguments, deps);
      // The conversation remembers the team the Coach built, so reopening it
      // brings the team back (0.10.0).
      if (tool.name === "update_team" && lastConversationId && (result as { applied?: boolean })?.applied) {
        void ipc
          .coachSetConversationTeam(lastConversationId, JSON.stringify(useTeamBuilder.getState().team))
          .catch(() => undefined);
      }
      try {
        await ipc.coachToolResult(tool.id, result);
        store.setStatus(tool.id, "done");
      } catch {
        store.setStatus(tool.id, "error");
      }
    };

    // Every tool, Rust or webview, reports its progress here so the Coach
    // shows all of them while it thinks.
    const step = (payload: CoachStep) => {
      lastConversationId = payload.conversation_id;
      let args: Record<string, unknown> = {};
      try {
        args = JSON.parse(payload.arguments || "{}");
      } catch {
        args = {};
      }
      useCoachToolStore.getState().upsert({
        id: payload.id,
        name: payload.name,
        detail: toolDetail(args),
        status: payload.status as "running" | "done" | "error",
      });
    };

    let disposed = false;
    const offs: (() => void)[] = [];
    const keep = (fn: () => void) => {
      if (disposed) fn();
      else offs.push(fn);
    };
    // Outside Tauri (Vite preview, tests) there is no event bridge.
    listen<CoachToolCall>("coach:tool", (event) => void handle(event.payload))
      .then(keep)
      .catch(() => undefined);
    listen<CoachStep>("coach:step", (event) => step(event.payload))
      .then(keep)
      .catch(() => undefined);
    return () => {
      disposed = true;
      for (const off of offs) off();
    };
  }, [qc]);
}
