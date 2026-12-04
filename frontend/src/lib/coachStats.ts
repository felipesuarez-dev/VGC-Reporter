export interface CoachMessageStats {
  input: number | null;
  output: number | null;
  reasoning: number | null;
  tps: number | null;
  cost: number | null;
  elapsedMs: number | null;
}

function number(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Normalizes the OpenAI/OpenCode Go usage object stored in `usage_json`. */
export function parseCoachMessageUsage(
  raw: string | null | undefined,
): CoachMessageStats | null {
  if (!raw) return null;
  let value: Record<string, unknown>;
  try {
    value = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (!value || typeof value !== "object") return null;
  const details = value.completion_tokens_details as
    | Record<string, unknown>
    | undefined;
  const opencode = value.opencode as Record<string, unknown> | undefined;
  const input =
    number(value.prompt_tokens) ??
    number(value.input_tokens) ??
    null;
  const output =
    number(value.completion_tokens) ??
    number(value.output_tokens) ??
    null;
  const reasoning = number(details?.reasoning_tokens);
  const tps = number(value.tokens_per_second);
  const elapsedMs = number(value.elapsed_ms);
  const cost =
    number(value.cost) ??
    number(opencode?.cost) ??
    null;
  if (
    input === null &&
    output === null &&
    reasoning === null &&
    tps === null &&
    cost === null
  ) {
    return null;
  }
  return { input, output, reasoning, tps, cost, elapsedMs };
}

export function formatCompactNumber(value: number | null): string {
  if (value === null) return "—";
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  return String(Math.round(value));
}
