import { describe, expect, it, vi } from "vitest";
import type { RegulationInfo } from "./types";

vi.mock("@tauri-apps/plugin-notification", () => ({
  isPermissionGranted: vi.fn(async () => true),
  requestPermission: vi.fn(async () => "granted"),
  sendNotification: vi.fn(),
}));

import { unseenRegulations } from "./notifications";

const reg = (id: string) => ({ id, code: id.slice(-3).toUpperCase() }) as RegulationInfo;

describe("unseenRegulations", () => {
  it("records the catalog silently on the first run", () => {
    const result = unseenRegulations([reg("regulation-m-c"), reg("regulation-m-d")], []);
    expect(result.unseen).toEqual([]);
    expect(result.known).toEqual(["regulation-m-c", "regulation-m-d"]);
  });

  it("reports only regulations it has not seen", () => {
    const result = unseenRegulations(
      [reg("regulation-m-c"), reg("regulation-m-d"), reg("regulation-m-e")],
      ["regulation-m-c", "regulation-m-d"],
    );
    expect(result.unseen.map((r) => r.id)).toEqual(["regulation-m-e"]);
    expect(result.known).toContain("regulation-m-e");
  });

  it("keeps the same array when nothing changed", () => {
    const known = ["regulation-m-c"];
    expect(unseenRegulations([reg("regulation-m-c")], known).known).toBe(known);
  });
});
