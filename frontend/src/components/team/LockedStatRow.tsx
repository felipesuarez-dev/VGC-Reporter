/**
 * Read-only stat row shown while a slot's stats are locked: a static bar and
 * the number, no inputs. A slider can't move under a scrolling thumb on
 * mobile if there is no slider (Felipe, 0.10.0).
 */
export function LockedStatRow({ label, value, max }: { label: string; value: number; max: number }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div className="flex items-center gap-2" data-testid="locked-stat">
      <span className="w-10 text-[10px] font-semibold uppercase" style={{ color: "var(--text-muted)" }}>
        {label}
      </span>
      <div
        className="h-1.5 flex-1 overflow-hidden rounded-full"
        style={{ backgroundColor: "var(--bg-elev-strong)" }}
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={value}
      >
        <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: "var(--accent)", opacity: 0.75 }} />
      </div>
      <span className="w-14 text-right text-xs tabular-nums" style={{ color: "var(--text)" }}>
        {value}
      </span>
    </div>
  );
}
