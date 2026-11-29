import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ArrowRight, Gauge, RotateCcw } from "lucide-react";
import { ipc } from "../../lib/ipc";
import { queryKeys } from "../../lib/queryKeys";
import { ALL_NATURES, canonicalSpeciesId, type Nature, type Pokemon } from "../../lib/types";
import { useDashboardStore } from "../../stores/dashboardStore";
import { SearchSelect } from "../ui/SearchSelect";
import { ToggleSwitch } from "../ui/FormControls";
import { natureLabel } from "../../lib/labels";
import {
  effectiveSpeed,
  spNeeded,
  spToStayBelow,
  speedOrder,
  type SpeedModifiers,
} from "../../lib/competitive/speed";
import { finalStat, slowNatureFor, speedNatureFor } from "../../lib/competitive/stats";
import { showdownSpriteFor } from "../../lib/spriteUrl";
import { PokemonSprite } from "../pokemon/PokemonSprite";

function isSpeedNature(nature: Nature | null): boolean {
  return nature === "Timid" || nature === "Jolly" || nature === "Hasty" || nature === "Naive";
}

export function SpeedCalculator() {
  const { t } = useTranslation();
  const format = useDashboardStore((s) => s.format);
  const { data: pokedex = [] } = useQuery({
    queryKey: queryKeys.pokedex.all,
    queryFn: () => ipc.listPokemon(),
  });
  const { data: meta } = useQuery({
    queryKey: queryKeys.meta(format),
    queryFn: () => ipc.getMetaStats(format),
  });

  const [species, setSpecies] = useState<Pokemon | null>(null);
  const [sp, setSp] = useState(0);
  const [nature, setNature] = useState<Nature | null>(null);
  const [stage, setStage] = useState(0);
  const [tailwind, setTailwind] = useState(false);
  const [scarf, setScarf] = useState(false);
  const [paralysis, setParalysis] = useState(false);
  const [ironBall, setIronBall] = useState(false);
  const [trickRoom, setTrickRoom] = useState(false);
  const [rival, setRival] = useState<Pokemon | null>(null);
  const [rivalSp, setRivalSp] = useState(32);
  const [rivalNature, setRivalNature] = useState<Nature | null>(null);

  const base = species?.base_stats.spe ?? 0;
  const mods: SpeedModifiers = {
    tailwind,
    choiceScarf: scarf,
    paralysis,
    ironBall,
    stage,
    trickRoom,
  };
  const speed = effectiveSpeed(finalStat("spe", base, sp, nature), mods);

  const rivalBase = rival?.base_stats.spe ?? 0;
  const rivalSpeed = rival
    ? effectiveSpeed(finalStat("spe", rivalBase, rivalSp, rivalNature), {
        tailwind,
        choiceScarf: scarf,
        paralysis,
        ironBall,
        stage,
      })
    : 0;
  const order = rival ? speedOrder(speed, rivalSpeed, trickRoom) : null;
  const needed = rival
    ? trickRoom
      ? spToStayBelow(base, rivalSpeed, nature, mods)
      : spNeeded(base, rivalSpeed, nature, mods)
    : null;

  const presets = species
    ? [
        {
          id: "max",
          label: t("calc.speed_max"),
          apply: () => {
            setSp(32);
            setNature(speedNatureFor(species.base_stats));
          },
        },
        {
          id: "neutral",
          label: t("calc.speed_neutral"),
          apply: () => {
            setSp(32);
            setNature(null);
          },
        },
        {
          id: "zero",
          label: t("calc.speed_zero"),
          apply: () => {
            setSp(0);
            setNature(null);
          },
        },
        {
          id: "min",
          label: t("calc.speed_min"),
          apply: () => {
            setSp(0);
            setNature(slowNatureFor(species.base_stats));
          },
        },
      ]
    : [];

  const rivalPresets = rival
    ? [
        {
          id: "max",
          label: t("calc.speed_max"),
          apply: () => setRivalNature(speedNatureFor(rival.base_stats)),
        },
        {
          id: "neutral",
          label: t("calc.speed_neutral"),
          apply: () => setRivalNature(null),
        },
        {
          id: "min",
          label: t("calc.speed_min"),
          apply: () => {
            setRivalSp(0);
            setRivalNature(slowNatureFor(rival.base_stats));
          },
        },
      ]
    : [];

  const speedTiers = useMemo(() => {
    if (!meta || pokedex.length === 0) return [];
    const byId = new Map(pokedex.map((p) => [canonicalSpeciesId(p.name), p]));
    return meta.pokemon.slice(0, 20).flatMap((entry) => {
      const mon = byId.get(canonicalSpeciesId(entry.species));
      if (!mon) return [];
      return [{ entry, mon, max: effectiveSpeed(finalStat("spe", mon.base_stats.spe, 32, "Timid")) }];
    });
  }, [meta, pokedex]);

  return (
    <div className="space-y-4">
      <section className="card space-y-3">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div>
            <label className="label">{t("calc.speed_pokemon")}</label>
            <SearchSelect
              value={species}
              options={pokedex}
              onChange={(value) => {
                setSpecies(value);
                setSp(0);
                setNature(value ? speedNatureFor(value.base_stats) : null);
              }}
              getOptionLabel={(p) => p.name}
              getOptionKey={(p) => p.id}
              renderOption={(p) => (
                <span className="flex items-center gap-2">
                  <PokemonSprite url={showdownSpriteFor(p.name)} name={p.name} size={22} />
                  <span className="truncate">{p.name}</span>
                  <span className="ml-auto text-[10px]" style={{ color: "var(--text-dim)" }}>
                    {p.base_stats.spe}
                  </span>
                </span>
              )}
              placeholder={t("calc.speed_search")}
              className="mt-1"
            />
          </div>
          <div>
            <label className="label">{t("calc.sp")}</label>
            <div className="mt-1 flex items-center gap-2">
              <input
                type="range"
                min={0}
                max={32}
                value={sp}
                onChange={(event) => setSp(Number(event.target.value))}
                className="flex-1"
                aria-label={t("calc.sp")}
              />
              <input
                type="number"
                min={0}
                max={32}
                value={sp}
                onChange={(event) =>
                  setSp(Math.max(0, Math.min(32, Number(event.target.value))))
                }
                className="input h-9 w-16 text-right"
              />
            </div>
            <div className="mt-2 flex flex-wrap gap-1">
              {presets.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className="btn-ghost h-7 text-[10px]"
                  onClick={preset.apply}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="label">{t("calc.nature")}</label>
            <select
              className="input mt-1 h-9"
              value={nature ?? ""}
              onChange={(event) =>
                setNature((event.target.value || null) as Nature | null)
              }
            >
              <option value="">—</option>
              {ALL_NATURES.map((value) => (
                <option key={value} value={value}>
                  {natureLabel(t, value)}
                  {isSpeedNature(value) ? " +Spe" : ""}
                </option>
              ))}
            </select>
            <div className="mt-2 text-[10px]" style={{ color: "var(--text-dim)" }}>
              {t("calc.speed_stats", { sp, base })}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-x-6 gap-y-1 border-t pt-3 md:grid-cols-2 lg:grid-cols-3" style={{ borderColor: "var(--border)" }}>
          <ToggleSwitch checked={tailwind} onChange={setTailwind} label={t("calc.speed_tailwind")} />
          <ToggleSwitch checked={scarf} onChange={setScarf} label={t("calc.speed_scarf")} />
          <ToggleSwitch checked={paralysis} onChange={setParalysis} label={t("calc.speed_paralysis")} />
          <ToggleSwitch checked={ironBall} onChange={setIronBall} label={t("calc.speed_iron_ball")} />
          <ToggleSwitch checked={trickRoom} onChange={setTrickRoom} label={t("calc.speed_trick_room")} />
          <label className="flex items-center justify-between gap-3 py-0.5">
            <span className="text-sm font-medium" style={{ color: "var(--text)" }}>
              {t("calc.speed_stage")}
            </span>
            <span className="flex items-center gap-1">
              <button type="button" className="btn-ghost h-7 w-7" onClick={() => setStage((v) => Math.max(-6, v - 1))}>−</button>
              <span className="w-6 text-center tabular-nums" style={{ color: "var(--accent)" }}>
                {stage > 0 ? `+${stage}` : stage}
              </span>
              <button type="button" className="btn-ghost h-7 w-7" onClick={() => setStage((v) => Math.min(6, v + 1))}>+</button>
            </span>
          </label>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="card space-y-3">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold" style={{ color: "var(--text)" }}>
            <Gauge size={14} />
            {t("calc.speed_result")}
          </h3>
          <div className="text-4xl font-bold tabular-nums" style={{ color: "var(--accent)" }}>
            {speed}
          </div>
          {species && (
            <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
              {species.name} · {t("calc.speed_base")} {base} · {sp} SP ·{" "}
              {nature ? natureLabel(t, nature) : t("calc.speed_neutral_nature")}
            </p>
          )}
        </section>

        <section className="card space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold" style={{ color: "var(--text)" }}>
              {t("calc.speed_rival")}
            </h3>
            <button
              type="button"
              className="btn-ghost h-7 text-[10px]"
              onClick={() => {
                setRival(null);
                setRivalSp(32);
                setRivalNature(null);
              }}
            >
              <RotateCcw size={11} className="mr-1" />
              {t("common.reset")}
            </button>
          </div>
          <SearchSelect
            value={rival}
            options={pokedex}
            onChange={(value) => {
              setRival(value);
              setRivalSp(32);
              setRivalNature(value ? speedNatureFor(value.base_stats) : null);
            }}
            getOptionLabel={(p) => p.name}
            getOptionKey={(p) => p.id}
            placeholder={t("calc.speed_rival_search")}
          />
          <div className="flex flex-wrap items-center gap-2">
            {rivalPresets.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className="btn-ghost h-7 text-[10px]"
                onClick={preset.apply}
              >
                {preset.label}
              </button>
            ))}
            <label className="flex items-center gap-1 text-[10px]" style={{ color: "var(--text-muted)" }}>
              SP
              <input
                type="number"
                min={0}
                max={32}
                value={rivalSp}
                onChange={(event) =>
                  setRivalSp(Math.max(0, Math.min(32, Number(event.target.value))))
                }
                className="input h-7 w-14 text-right"
              />
            </label>
          </div>
          {rival && (
            <div className="space-y-1 text-[11px]">
              <div className="flex items-center justify-between">
                <span style={{ color: "var(--text-muted)" }}>{rival.name}</span>
                <span className="text-lg font-bold tabular-nums" style={{ color: "var(--text)" }}>
                  {rivalSpeed}
                </span>
              </div>
              <div
                className="flex items-center gap-1 font-semibold"
                style={{
                  color:
                    order === "first"
                      ? "var(--success, #22c55e)"
                      : order === "second"
                        ? "var(--danger, #ef4444)"
                        : "var(--warning)",
                }}
              >
                <ArrowRight size={12} />
                {order === "first"
                  ? t("calc.speed_we_first")
                  : order === "second"
                    ? t("calc.speed_they_first")
                    : t("calc.speed_tie")}
                {trickRoom ? ` · ${t("calc.speed_trick_room")}` : ""}
              </div>
              {needed && (
                <p style={{ color: "var(--text-muted)" }}>
                  {needed.possible
                    ? t("calc.speed_needed", { sp: needed.sp, speed: needed.speed })
                    : t("calc.speed_unreachable", { speed: needed.speed })}
                </p>
              )}
            </div>
          )}
        </section>
      </div>

      <section className="card space-y-2">
        <h3 className="text-sm font-semibold" style={{ color: "var(--text)" }}>
          {t("calc.speed_tiers")}
        </h3>
        <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
          {t("calc.speed_tiers_hint")}
        </p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[26rem] text-left text-xs">
            <thead>
              <tr style={{ color: "var(--text-dim)" }}>
                <th className="px-1 py-1 font-medium">#</th>
                <th className="px-1 py-1 font-medium">{t("meta.pokemon")}</th>
                <th className="px-1 py-1 text-right font-medium">{t("calc.speed_base")}</th>
                <th className="px-1 py-1 text-right font-medium">{t("calc.speed_max")}</th>
              </tr>
            </thead>
            <tbody>
              {speedTiers.map(({ entry, mon, max }, index) => (
                <tr
                  key={entry.species}
                  className="border-t"
                  style={{ borderColor: "var(--border)" }}
                >
                  <td className="px-1 py-1 tabular-nums" style={{ color: "var(--text-dim)" }}>{index + 1}</td>
                  <td className="px-1 py-1">
                    <span className="flex items-center gap-2" style={{ color: "var(--text)" }}>
                      <PokemonSprite url={showdownSpriteFor(mon.name)} name={mon.name} size={22} />
                      {mon.name}
                    </span>
                  </td>
                  <td className="px-1 py-1 text-right tabular-nums" style={{ color: "var(--text-muted)" }}>{mon.base_stats.spe}</td>
                  <td className="px-1 py-1 text-right font-semibold tabular-nums" style={{ color: "var(--accent)" }}>{max}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
