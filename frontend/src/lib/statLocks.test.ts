import { describe, expect, it } from "vitest";
import { initialStatLocks, toggleAllLocks, toggleLock } from "./statLocks";

describe("stat locks", () => {
  it("opens locked by default, remembers or stays off per the setting", () => {
    expect(initialStatLocks("locked", [false, false, false, false, false, false])).toEqual(Array(6).fill(true));
    expect(initialStatLocks("remember", [true, false, true, false, true, false])).toEqual([true, false, true, false, true, false]);
    expect(initialStatLocks("off", [true, true, true, true, true, true])).toEqual(Array(6).fill(false));
  });

  it("the general lock locks all unless all are locked", () => {
    expect(toggleAllLocks([true, false, true, true, true, true])).toEqual(Array(6).fill(true));
    expect(toggleAllLocks(Array(6).fill(true))).toEqual(Array(6).fill(false));
    expect(toggleLock(Array(6).fill(true), 2)[2]).toBe(false);
  });
});
