import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Shield } from "lucide-react";
import type { Field, Pokemon as CalcPokemon } from "@smogon/calc";
import { evsToStatPoints, statPointsToEvs } from "../../lib/champions";
import { survivalSpread } from "../../lib/competitive/survival";
import type { EvSpread, Nature } from "../../lib/types";

interface Defender {
  species: string;
  item: string | null;
  ability: string | null;
  nature: Nature | null;
  evs: EvSpread;
}

/**
 * "Survive this hit": the least HP + defense stat points that take every roll
 * of the move, applied to the defender with one click. Idea from
 * PokeChampions Core's EV Lab, rewritten for Champions stat points.
 */
export function SurvivalHint({
  attacker,
  defender,
  move,
  field,
  onApply,
}: {
  attacker: CalcPokemon;
  defender: Defender;
  move: string;
  field: Field;
  onApply: (evs: EvSpread) => void;
}) {
  const { t } = useTranslation();
  const [result, setResult] = useState<ReturnType<typeof survivalSpread> | undefined>();
  const points = evsToStatPoints(defender.evs);

  if (result === undefined) {
    return (
      <button
        type="button"
        className="btn-ghost mt-2 h-7 text-[11px]"
        onClick={() =>
          setResult(survivalSpread(attacker, { ...defender, stat_points: points }, move, field))
        }
      >
        <Shield size={12} className="mr-1" />
        {t("damage_calc.survive")}
      </button>
    );
  }
  if (result === null) {
    return (
      <p className="mt-2 text-[11px]" style={{ color: "var(--danger)" }}>
        {t("damage_calc.survive_impossible")}
      </p>
    );
  }
  const statLabel = result.stat === "def" ? t("stats.def") : t("stats.spd");
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]" style={{ color: "var(--text)" }}>
      <Shield size={12} style={{ color: "var(--success)" }} />
      {t("damage_calc.survive_result", { hp: result.hp, def: result.def, stat: statLabel, total: result.total })}
      <button
        type="button"
        className="btn-ghost h-7 text-[11px]"
        onClick={() =>
          onApply(statPointsToEvs({ ...points, hp: result.hp, [result.stat]: result.def }))
        }
      >
        {t("damage_calc.survive_apply")}
      </button>
    </div>
  );
}
