import { describe, expect, it } from "vitest";
import { discordActivityKey } from "./discordActivity";

describe("discordActivityKey", () => {
  it("maps routes to generic texts and never leaks ids", () => {
    expect(discordActivityKey("/team-builder/42")).toBe("discord.activity.team_builder");
    expect(discordActivityKey("/lab")).toBe("discord.activity.lab");
    expect(discordActivityKey("/unknown")).toBe("discord.activity.dashboard");
    expect(discordActivityKey("/")).toBe("discord.activity.dashboard");
  });
});
