import { describe, expect, it } from "vitest";
import type { CoachMessage } from "../types";
import { turnToolsBefore } from "./turnTools";

const m = (role: string, content = "", tool_calls_json: string | null = null) =>
  ({ role, content, tool_calls_json }) as unknown as CoachMessage;

const calls = (...items: [string, object][]) =>
  JSON.stringify(items.map(([name, args]) => ({ function: { name, arguments: JSON.stringify(args) } })));

describe("turnToolsBefore", () => {
  const history = [
    m("user", "¿cómo le gano a Heatran?"),
    m("assistant", "", calls(["get_meta_usage", {}], ["counters", { species: "Heatran" }])),
    m("tool", "{}"),
    m("tool", "{}"),
    m("assistant", "", calls(["damage_calc", { move: "Earthquake" }])),
    m("tool", "{}"),
    m("assistant", "Usa Garchomp…"),
    m("user", "gracias"),
    m("assistant", "¡De nada!"),
  ];

  it("lists every tool of the turn in order, with its main argument", () => {
    expect(turnToolsBefore(history, 6)).toEqual([
      { name: "get_meta_usage", detail: undefined },
      { name: "counters", detail: "Heatran" },
      { name: "damage_calc", detail: "Earthquake" },
    ]);
  });

  it("stops at the previous user message and skips non-final bubbles", () => {
    expect(turnToolsBefore(history, 8)).toEqual([]);
    expect(turnToolsBefore(history, 1)).toEqual([]);
  });
});
