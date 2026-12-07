import { describe, expect, it } from "vitest";
import {
  formatSyncCode,
  formatSyncCountdown,
  normalizeSyncCode,
  parseSyncInput,
  parseSyncTicket,
  secondsRemaining,
  syncTicketToHttpUrl,
  SYNC_STATE_ORDER,
  syncErrorKey,
} from "./sync";

const TOKEN = "a".repeat(32);
// Exactly what Rust's format_ticket writes (v3 since 0.8.0).
const TICKET = `vgcreporter://sync?v=3&code=AB23CD45&token=${TOKEN}&host=192.168.1.20&port=47821&alt=10.0.0.4`;

describe("sync ticket parser", () => {
  it("normalizes unambiguous codes", () => {
    expect(normalizeSyncCode(" ab23cd45 ")).toBe("AB23CD45");
    expect(normalizeSyncCode("AB12CD34")).toBeNull();
    expect(normalizeSyncCode("ABC")).toBeNull();
    expect(formatSyncCode("AB23CD45")).toBe("AB23 CD45");
  });

  it("parses a versioned QR ticket", () => {
    const ticket = parseSyncTicket(TICKET);
    expect(ticket).toEqual({
      version: 3,
      code: "AB23CD45",
      token: TOKEN,
      host: "192.168.1.20",
      port: 47821,
      alt_hosts: ["10.0.0.4"],
    });
    expect(syncTicketToHttpUrl(TICKET)).toBe("http://192.168.1.20:47821/sync/v1/bundle");
  });

  it("rejects wrong versions, codes, tokens, hosts and ports", () => {
    // The version is Rust's call: a newer ticket must reach the backend.
    expect(parseSyncTicket(TICKET.replace("v=3", "v=4")).version).toBe(4);
    expect(() => parseSyncTicket(TICKET.replace("v=3", "v=x"))).toThrow();
    expect(() =>
      parseSyncTicket(TICKET.replace("code=AB23CD45", "code=AB12CD34")),
    ).toThrow();
    expect(() =>
      parseSyncTicket(TICKET.replace(TOKEN, "short")),
    ).toThrow();
    expect(() =>
      parseSyncTicket(TICKET.replace("host=192.168.1.20", "host=bad/host")),
    ).toThrow();
    expect(() => parseSyncTicket(TICKET.replace("port=47821", "port=0"))).toThrow();
    expect(() => parseSyncTicket("https://example.com")).toThrow();
  });

  it("keeps legacy HTTP URLs as the advanced fallback", () => {
    expect(parseSyncInput("http://192.168.1.20:47821/bundle?token=abc")).toEqual({
      kind: "legacy",
      url: "http://192.168.1.20:47821/bundle?token=abc",
    });
  });

  it("counts down and exposes the state order", () => {
    const now = Date.parse("2026-11-22T20:00:00Z");
    expect(secondsRemaining("2026-11-22T20:05:00Z", now)).toBe(300);
    expect(formatSyncCountdown(300)).toBe("5:00");
    expect(formatSyncCountdown(9)).toBe("0:09");
    expect(formatSyncCountdown(0)).toBe("0:00");
    expect(SYNC_STATE_ORDER[0]).toBe("waiting");
    expect(SYNC_STATE_ORDER).toContain("imported");
  });
});

describe("syncErrorKey", () => {
  it("turns backend codes into translation keys and never leaks raw text", () => {
    expect(syncErrorKey({ kind: "sync", message: "no_answer" })).toBe("no_answer");
    expect(syncErrorKey({ kind: "sync", message: "something new" })).toBe("generic");
    expect(syncErrorKey({ kind: "http", message: "error sending request" })).toBe("unreachable");
    expect(syncErrorKey(new Error("ticket_invalid"))).toBe("ticket_invalid");
    expect(syncErrorKey("boom")).toBe("generic");
  });
});
