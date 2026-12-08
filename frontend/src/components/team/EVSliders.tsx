import { useTranslation } from "react-i18next";
import type { EvSpread } from "../../lib/types";
import { statLabel, type StatKey } from "../../lib/labels";
import { LockedStatRow } from "./LockedStatRow";

const STAT_KEYS: (keyof EvSpread)[] = ["hp", "atk", "def", "spa", "spd", "spe"];

interface Props {
  value: EvSpread;
  onChange: (next: EvSpread) => void;
  locked?: boolean;
}

export function EVSliders({ value, onChange, locked = false }: Props) {
  const { t } = useTranslation();
  const total = STAT_KEYS.reduce((a, k) => a + value[k], 0);
  const over = total > 508;

  return (
    <div className="space-y-1">
      {STAT_KEYS.map((k) => locked ? (
        <LockedStatRow key={k} label={statLabel(t, k as StatKey)} value={value[k]} max={252} />
      ) : (
        <div key={k} className="flex items-center gap-2">
          <span
            className="w-10 text-[10px] font-semibold uppercase"
            style={{ color: "var(--text-muted)" }}
          >
            {statLabel(t, k as StatKey)}
          </span>
          <input
            type="range"
            min={0}
            max={252}
            step={4}
            value={value[k]}
            onChange={(e) => onChange({ ...value, [k]: Number(e.target.value) })}
            className="flex-1 accent-brand-500"
          />
          <input
            type="number"
            min={0}
            max={252}
            step={4}
            value={value[k]}
            onChange={(e) => onChange({ ...value, [k]: Number(e.target.value) })}
            className="w-14 rounded border px-1 py-0.5 text-right text-xs"
            style={{
              backgroundColor: "var(--bg-elev)",
              borderColor: "var(--border)",
              color: "var(--text)",
            }}
          />
        </div>
      ))}
      <div
        className="text-right text-[10px]"
        style={{ color: over ? "var(--danger)" : "var(--text-dim)" }}
      >
        {total} / 508
      </div>
    </div>
  );
}
