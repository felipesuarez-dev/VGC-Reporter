import type { CoachMessage } from "../types";

export interface TurnTool {
  name: string;
  detail?: string;
}

function toolArgsDetail(raw: string | undefined): string | undefined {
  try {
    const args = JSON.parse(raw || "{}") as Record<string, unknown>;
    if (typeof args.species === "string") return args.species;
    if (Array.isArray(args.species)) return args.species.join(", ");
    if (typeof args.move === "string") return args.move;
    if (typeof args.format === "string") return args.format;
  } catch {
    // Arguments are model output; an unreadable one just has no detail.
  }
  return undefined;
}

/**
 * Tools used in the turn that ends at `index`: every tool call since the
 * previous user message. Shown inside the answer's reasoning, like skills.
 */
export function turnToolsBefore(messages: CoachMessage[], index: number): TurnTool[] {
  if (messages[index]?.role !== "assistant" || !messages[index].content) return [];
  const out: TurnTool[] = [];
  for (let i = index - 1; i >= 0 && messages[i].role !== "user"; i -= 1) {
    const raw = messages[i].tool_calls_json;
    if (!raw) continue;
    try {
      const calls = JSON.parse(raw) as { function?: { name?: string; arguments?: string } }[];
      for (const call of calls.reverse()) {
        if (call.function?.name) {
          out.unshift({ name: call.function.name, detail: toolArgsDetail(call.function.arguments) });
        }
      }
    } catch {
      // A malformed record is skipped; the answer still renders.
    }
  }
  return out;
}

