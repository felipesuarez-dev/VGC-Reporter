import type { StatLockMode } from "../stores/uiStore";

const ALL = (value: boolean) => [true, true, true, true, true, true].map(() => value);

/** The locks a builder opens with, per the Ajustes mode. */
export function initialStatLocks(mode: StatLockMode, remembered: readonly boolean[]): boolean[] {
  if (mode === "off") return ALL(false);
  if (mode === "remember" && remembered.length === 6) return [...remembered];
  return ALL(true);
}

/** The general lock: lock everything unless all slots are already locked. */
export function toggleAllLocks(locks: readonly boolean[]): boolean[] {
  return ALL(!locks.every(Boolean));
}

export function toggleLock(locks: readonly boolean[], slot: number): boolean[] {
  return locks.map((locked, index) => (index === slot ? !locked : locked));
}
