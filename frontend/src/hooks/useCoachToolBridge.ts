import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { listen } from "@tauri-apps/api/event";
import { ipc } from "../lib/ipc";
import { queryKeys } from "../lib/queryKeys";
import { runCoachTool, type CoachToolDeps } from "../lib/coach/tools";
import type { CoachToolCall, Format } from "../lib/types";
import { useCoachToolStore } from "../stores/coachToolStore";
import { useDashboardStore } from "../stores/dashboardStore";
import { useTeamBuilder } from "../stores/teamBuilderStore";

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
      activeFormat: () => useDashboardStore.getState().format,
      draft: {
        get: () => useTeamBuilder.getState().team,
        set: (team) => useTeamBuilder.getState().setTeam(team),
      },
      validateTeam: (team) => ipc.validateTeam(team, team.format),
    };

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
      try {
        await ipc.coachToolResult(tool.id, result);
        store.setStatus(tool.id, "done");
      } catch {
        store.setStatus(tool.id, "error");
      }
    };

    let disposed = false;
    let off: (() => void) | undefined;
    listen<CoachToolCall>("coach:tool", (event) => void handle(event.payload))
      .then((fn) => {
        if (disposed) fn();
        else off = fn;
      })
      // Outside Tauri (Vite preview, tests) there is no event bridge.
      .catch(() => undefined);
    return () => {
      disposed = true;
      off?.();
    };
  }, [qc]);
}
