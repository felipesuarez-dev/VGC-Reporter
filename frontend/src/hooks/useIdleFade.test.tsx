import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useIdleFade } from "./useIdleFade";

describe("useIdleFade", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("starts idle and wakes on touch", () => {
    const { result } = renderHook(() => useIdleFade({ delayMs: 1000 }));
    expect(result.current.idle).toBe(true);
    act(() => result.current.wake());
    expect(result.current.idle).toBe(false);
  });

  it("returns to idle after the delay without interaction", () => {
    const { result } = renderHook(() => useIdleFade({ delayMs: 1000 }));
    act(() => result.current.wake());
    act(() => vi.advanceTimersByTime(999));
    expect(result.current.idle).toBe(false);
    act(() => vi.advanceTimersByTime(1));
    expect(result.current.idle).toBe(true);
  });

  it("each interaction restarts the countdown", () => {
    const { result } = renderHook(() => useIdleFade({ delayMs: 1000 }));
    act(() => result.current.wake());
    act(() => vi.advanceTimersByTime(800));
    act(() => result.current.wake());
    act(() => vi.advanceTimersByTime(800));
    expect(result.current.idle).toBe(false);
  });

  it("never fades while something is open", () => {
    const { result, rerender } = renderHook(
      ({ active }) => useIdleFade({ delayMs: 1000, active }),
      { initialProps: { active: true } },
    );
    expect(result.current.idle).toBe(false);
    act(() => vi.advanceTimersByTime(5000));
    expect(result.current.idle).toBe(false);
    rerender({ active: false });
    expect(result.current.idle).toBe(false);
    act(() => vi.advanceTimersByTime(1000));
    expect(result.current.idle).toBe(true);
  });
});
