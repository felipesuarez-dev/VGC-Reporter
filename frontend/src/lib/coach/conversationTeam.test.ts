import { describe, expect, it } from "vitest";
import { emptyTeam, emptyTeamMember, type Team } from "../types";
import { conversationTeamAction, parseConversationTeam } from "./conversationTeam";

const team = (species: string[], over: Partial<Team> = {}): Team => ({
  ...emptyTeam("regulation-m-d" as Team["format"]),
  members: [...species.map((s) => emptyTeamMember(s)), ...Array(6 - species.length).fill(0).map(() => emptyTeamMember())],
  ...over,
});

describe("conversation team", () => {
  it("ignores empty or broken stored teams", () => {
    expect(parseConversationTeam(null)).toBeNull();
    expect(parseConversationTeam("{oops")).toBeNull();
    expect(parseConversationTeam(JSON.stringify(team([])))).toBeNull();
    expect(parseConversationTeam(JSON.stringify(team(["Rillaboom"])))?.members[0].species).toBe("Rillaboom");
  });

  it("selects a saved team that still exists", () => {
    expect(conversationTeamAction(team(["Rillaboom"], { id: 7 }), team([]), [team(["Rillaboom"], { id: 7 })])).toEqual({ kind: "select", id: 7 });
    const savedTwin = team(["Rillaboom"], { id: 9, name: "Grassy" });
    expect(conversationTeamAction(team(["Rillaboom"], { name: "Grassy" }), team(["Garchomp"]), [savedTwin])).toEqual({ kind: "select", id: 9 });
  });

  it("loads into an empty or matching draft, and offers instead of overwriting other work", () => {
    const built = team(["Rillaboom", "Incineroar"]);
    expect(conversationTeamAction(built, team([]), []).kind).toBe("load");
    expect(conversationTeamAction(built, team(["Incineroar", "Rillaboom"]), []).kind).toBe("load");
    expect(conversationTeamAction(built, team(["Garchomp"]), []).kind).toBe("offer");
    expect(conversationTeamAction(built, team(["Garchomp"], { id: 3 }), [team(["Garchomp"], { id: 3 })]).kind).toBe("load");
  });

  it("rebuilds the team of an old conversation from its last update_team call", async () => {
    const { teamFromMessages } = await import("./conversationTeam");
    const call = (name: string, team: unknown) =>
      JSON.stringify([{ id: "x", type: "function", function: { name, arguments: JSON.stringify({ team }) } }]);
    const msg = (tool_calls_json: string | null) =>
      ({ id: 1, conversation_id: "c", role: "assistant", content: "", tool_calls_json }) as never;
    const messages = [
      msg(call("update_team", { name: "Old", members: [{ species: "Garchomp" }] })),
      msg(null),
      msg(call("update_team", { name: "Grassy", members: [{ species: "Rillaboom", moves: ["Fake Out"] }] })),
      msg(call("validate_team", { members: [{ species: "Pikachu" }] })),
    ];
    const team = teamFromMessages(messages);
    expect(team?.name).toBe("Grassy");
    expect(team?.members[0].species).toBe("Rillaboom");
    expect(team?.members).toHaveLength(6);
    expect(teamFromMessages([msg(null)])).toBeNull();
  });

  it("prefers the team the Coach built later over the one the conversation started with", async () => {
    const { latestConversationTeam } = await import("./conversationTeam");
    const msg = (team: unknown) =>
      ({
        id: 1,
        conversation_id: "c",
        role: "assistant",
        content: "",
        tool_calls_json: JSON.stringify([{ function: { name: "update_team", arguments: JSON.stringify({ team }) } }]),
      }) as never;
    const started = JSON.stringify(team(["Salamence"], { id: 2, name: "Copia" }));
    const built = msg({ name: "Grassy", members: [{ species: "Rillaboom" }] });
    expect(latestConversationTeam(started, [built])?.name).toBe("Grassy");
    const saved = JSON.stringify(team(["Rillaboom"], { id: 4, name: "Grassy" }));
    expect(latestConversationTeam(saved, [built])?.id).toBe(4);
    expect(latestConversationTeam(started, [])?.id).toBe(2);
  });
});
