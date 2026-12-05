import type { LucideIcon } from "lucide-react";
import { cn } from "../../lib/cn";

export interface SourceTab<T extends string> {
  id: T;
  icon: LucideIcon;
  label: string;
  count: number;
}

/** Official / community tab strip shared by upcoming and recent tournaments. */
export function SourceTabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
}: {
  tabs: readonly SourceTab<T>[];
  value: T;
  onChange: (next: T) => void;
  label: string;
}) {
  return (
    <div
      className="flex overflow-hidden rounded-lg border"
      style={{ borderColor: "var(--border)" }}
      role="tablist"
      aria-label={label}
    >
      {tabs.map((entry) => {
        const Icon = entry.icon;
        const active = value === entry.id;
        return (
          <button
            key={entry.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(entry.id)}
            className={cn(
              "flex h-8 items-center gap-1.5 px-3 text-[11px] font-medium transition-colors",
              active
                ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                : "text-[var(--text-muted)] hover:bg-[var(--bg-elev-strong)]",
            )}
          >
            <Icon size={13} />
            {entry.label}
            <span
              className="rounded-full px-1.5 py-0.5 text-[9px] font-semibold"
              style={{
                backgroundColor: active ? "var(--accent)" : "var(--bg-elev-strong)",
                color: active ? "var(--accent-contrast, #fff)" : "var(--text-dim)",
              }}
            >
              {entry.count}
            </span>
          </button>
        );
      })}
    </div>
  );
}
