import { useCallback, useEffect, useRef, useState } from "react";

interface IdleFadeOptions {
  /** Time without interaction before the control fades back. */
  delayMs?: number;
  /** While true (a sheet/widget open, a drag) the control stays opaque. */
  active?: boolean;
}

/**
 * Floating controls rest translucent and turn opaque while used. CSS
 * `:hover`/`:focus-within` cannot do this on touch screens: both stick after a
 * tap, so the control would never fade back. A timer restarted by every
 * interaction does.
 */
export function useIdleFade({ delayMs = 2500, active = false }: IdleFadeOptions = {}) {
  const [awake, setAwake] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  const schedule = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setAwake(false), delayMs);
  }, [delayMs]);

  const wake = useCallback(() => {
    setAwake(true);
    schedule();
  }, [schedule]);

  const wasActive = useRef(active);
  useEffect(() => {
    if (active) window.clearTimeout(timer.current);
    // Closing a sheet restarts the countdown instead of fading at once.
    else if (wasActive.current) wake();
    wasActive.current = active;
  }, [active, wake]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  return {
    idle: !active && !awake,
    wake,
    /** Spread on the control's root element. */
    handlers: { onPointerDown: wake, onFocus: wake, onPointerEnter: wake },
  };
}
