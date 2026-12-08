import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Lock, LockOpen } from "lucide-react";
import type {
  BuildMode,
  MoveSummary,
  Nature,
  Pokemon,
  PokemonType,
  TeamMember,
} from "../../lib/types";
import { ALL_NATURES } from "../../lib/types";
import { evsToStatPoints, statPointsToEvs } from "../../lib/champions";
import { finalStats } from "../../lib/competitive/stats";
import { NATURE_EFFECTS } from "../../lib/natures";
import { natureLabel, statLabel } from "../../lib/labels";
import { ipc } from "../../lib/ipc";
import { useLocalize } from "../../hooks/useTranslations";
import { EVSliders } from "./EVSliders";
import { StatPointSliders } from "./StatPointSliders";
import { PokemonSprite } from "../pokemon/PokemonSprite";
import { resolveSpecies } from "../../lib/speciesLookup";
import { canonicalSpeciesId } from "../../lib/types";
import { useMegaStones } from "../../hooks/useMegaStones";
import { TypeBadge } from "../pokemon/TypeBadge";
import { SearchSelect } from "../ui/SearchSelect";

interface Props {
  slot: number;
  value: TeamMember;
  pokedex: Pokemon[];
  items: string[];
  moves: string[];
  mode: BuildMode;
  onChange: (m: TeamMember) => void;
  /** Stats are read-only while locked. Without `onToggleLock` there is no lock. */
  locked?: boolean;
  onToggleLock?: () => void;
}

export function TeamMemberForm({
  slot,
  value,
  pokedex,
  items,
  moves,
  mode,
  onChange,
  locked = false,
  onToggleLock,
}: Props) {
  const { t } = useTranslation();
  const localize = useLocalize();

  const speciesKey = value.species.trim();
  const { data: speciesMoves = [] } = useQuery({
    queryKey: ["moves-for-species", speciesKey],
    queryFn: () => ipc.listMovesForSpecies(speciesKey),
    enabled: speciesKey.length > 0,
    staleTime: 24 * 60 * 60 * 1000,
  });

  const moveOptions: MoveSummary[] = speciesMoves.length > 0
    ? speciesMoves
    : moves.map((name) => ({
        id: name.toLowerCase().replace(/[^a-z0-9]/g, ""),
        name,
        type_: "Normal" as PokemonType,
        category: "Status",
      }));
  const moveByName = useMemo(() => {
    const m = new Map<string, MoveSummary>();
    for (const mv of moveOptions) m.set(mv.name, mv);
    return m;
  }, [moveOptions]);

  const selected = useMemo(
    () => resolveSpecies(value.species, pokedex),
    [pokedex, value.species],
  );
  const final = selected
    ? finalStats(selected.base_stats, value.stat_points, value.nature)
    : null;
  const natureEffect = value.nature
    ? NATURE_EFFECTS.find((entry) => entry.nature === value.nature) ?? null
    : null;
  const stones = useMegaStones();
  // The real stone → Mega mapping (Showdown items.js), not "-ite" in the
  // name: Eviolite is not a Mega Stone and X/Y stones pick their own forme.
  const mega = useMemo(() => {
    if (!selected || !value.item) return undefined;
    const item = canonicalSpeciesId(value.item);
    const base = canonicalSpeciesId(selected.name);
    const entry = (stones.data ?? []).find(
      (stone) => canonicalSpeciesId(stone.item) === item && canonicalSpeciesId(stone.species) === base,
    );
    return entry ? resolveSpecies(entry.mega, pokedex) : undefined;
  }, [pokedex, selected, value.item, stones.data]);

  const setMove = (i: number, mv: MoveSummary | null) => {
    const next = [...value.moves];
    next[i] = mv?.name ?? "";
    onChange({ ...value, moves: next });
  };

  return (
    <div className="card space-y-3">
      <div className="flex items-center gap-3">
        <div className="flex h-16 w-16 items-center justify-center">
          {selected ? (
            <PokemonSprite
              url={selected.sprite_url}
              fallbackUrl={selected.sprite_fallback_url}
              homeUrl={selected.home_sprite_url}
              name={selected.name}
              size={64}
            />
          ) : (
            <div className="h-16 w-16 rounded-full border-2 border-dashed border-[var(--border)]" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <label className="label">Slot {slot + 1}</label>
          {value.nickname?.trim() && selected && (
            <div className="mt-0.5 leading-tight" data-testid="member-nickname">
              <div className="truncate text-sm font-semibold" style={{ color: "var(--text)" }}>
                {value.nickname}
              </div>
              <div className="truncate text-[10px]" style={{ color: "var(--text-dim)" }}>
                {selected.name}
              </div>
            </div>
          )}
          <SearchSelect<Pokemon>
            value={selected ?? null}
            options={pokedex}
            onChange={(p) => onChange({ ...value, species: p?.name ?? "" })}
            getOptionLabel={(p) => p.name}
            getOptionKey={(p) => p.id}
            placeholder={t("team_builder.pokemon")}
            className="mt-1"
          />
        </div>
      </div>

      <div>
        <label className="label" htmlFor={`nickname-${slot}`}>
          {t("team_builder.nickname")}
        </label>
        <input
          id={`nickname-${slot}`}
          className="input mt-1"
          maxLength={12}
          value={value.nickname ?? ""}
          placeholder={selected ? t("team_builder.nickname_placeholder", { species: selected.name }) : ""}
          disabled={!selected}
          onChange={(event) => onChange({ ...value, nickname: event.target.value || null })}
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="label">{t("team_builder.item")}</label>
          <SearchSelect<string>
            value={value.item}
            options={items}
            onChange={(it) => onChange({ ...value, item: it })}
            getOptionLabel={(it) => localize("item", it)}
            placeholder={t("team_builder.item")}
            className="mt-1"
          />
        </div>
        <div>
          <label className="label">{t("team_builder.ability")}</label>
          <SearchSelect<string>
            value={value.ability}
            options={selected?.abilities ?? []}
            onChange={(ab) => onChange({ ...value, ability: ab })}
            getOptionLabel={(ab) => localize("ability", ab)}
            placeholder={t("team_builder.ability")}
            disabled={!selected}
            className="mt-1"
          />
        </div>
        <div>
          <label className="label">{t("team_builder.nature")}</label>
          <SearchSelect<Nature>
            value={value.nature}
            options={[...ALL_NATURES]}
            onChange={(n) => onChange({ ...value, nature: n })}
            getOptionLabel={(n) => natureLabel(t, n)}
            placeholder={t("team_builder.nature")}
            className="mt-1"
          />
          {value.nature && (
            <p className="mt-1 text-[10px]" style={{ color: "var(--text-dim)" }}>
              {natureEffect?.up && natureEffect.down ? (
                <>
                  <span style={{ color: "var(--success)" }}>
                    ▲ {statLabel(t, natureEffect.up)} +10%
                  </span>
                  {" · "}
                  <span style={{ color: "var(--danger)" }}>
                    ▼ {statLabel(t, natureEffect.down)} −10%
                  </span>
                </>
              ) : (
                t("team_builder.nature_neutral")
              )}
            </p>
          )}
        </div>
      </div>

      <div>
        <label className="label">{t("team_builder.moves")}</label>
        <div className="mt-1 grid grid-cols-2 gap-2">
          {[0, 1, 2, 3].map((i) => {
            const current = value.moves[i]
              ? moveByName.get(value.moves[i]) ?? {
                  id: value.moves[i],
                  name: value.moves[i],
                  type_: "Normal" as PokemonType,
                  category: "Status" as const,
                }
              : null;
            return (
              <SearchSelect<MoveSummary>
                key={i}
                value={current}
                options={moveOptions}
                onChange={(mv) => setMove(i, mv)}
                getOptionLabel={(m) => localize("move", m.name)}
                getOptionKey={(m) => m.id}
                placeholder={`${t("team_builder.moves")} ${i + 1}`}
                renderOption={(opt) => (
                  <span className="flex min-w-0 flex-1 items-center gap-2">
                    <span className="truncate">{localize("move", opt.name)}</span>
                    <TypeBadge type={opt.type_} />
                  </span>
                )}
                renderValue={(mv) => (
                  <span className="flex min-w-0 flex-1 items-center justify-between gap-1.5">
                    <span className="truncate" style={{ color: "var(--text)" }}>
                      {localize("move", mv.name)}
                    </span>
                    {moveByName.has(mv.name) && <TypeBadge type={mv.type_} />}
                  </span>
                )}
              />
            );
          })}
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between gap-2">
          <label className="label">
            {mode === "champions" ? t("team_builder.stat_points") : t("team_builder.evs")}
          </label>
          {onToggleLock && (
            <button
              type="button"
              onClick={onToggleLock}
              className="flex h-8 w-8 items-center justify-center rounded-lg border transition-colors"
              style={{
                borderColor: locked ? "var(--border)" : "color-mix(in srgb, var(--accent) 55%, var(--border))",
                backgroundColor: locked ? "transparent" : "var(--accent-soft)",
                color: locked ? "var(--text-muted)" : "var(--accent)",
              }}
              title={locked ? t("team_builder.stats_unlock") : t("team_builder.stats_lock")}
              aria-label={locked ? t("team_builder.stats_unlock") : t("team_builder.stats_lock")}
              aria-pressed={!locked}
              data-testid={`stat-lock-${slot}`}
            >
              {locked ? <Lock size={14} /> : <LockOpen size={14} />}
            </button>
          )}
        </div>
        <div className="mt-1">
          {mode === "champions" ? (
            <StatPointSliders
              locked={locked}
              value={value.stat_points}
              onChange={(statPoints) =>
                onChange({
                  ...value,
                  stat_points: statPoints,
                  evs: statPointsToEvs(statPoints),
                  level: 50,
                })
              }
            />
          ) : (
            <EVSliders
              locked={locked}
              value={value.evs}
              onChange={(evs) =>
                onChange({
                  ...value,
                  evs,
                  stat_points: evsToStatPoints(evs),
                })
              }
            />
          )}
        </div>
      </div>

      {final && (
        <div className="grid grid-cols-6 gap-1 rounded-lg border px-1.5 py-2 text-center text-[10px]"
          style={{ borderColor: "var(--border)", backgroundColor: "var(--bg-elev)" }}
        >
          {(["hp", "atk", "def", "spa", "spd", "spe"] as const).map((stat) => {
            const boosted = natureEffect?.up === stat;
            const lowered = natureEffect?.down === stat;
            return (
              <div key={stat}>
                <div
                  className="uppercase"
                  style={{
                    color: boosted
                      ? "var(--success)"
                      : lowered
                        ? "var(--danger)"
                        : "var(--text-dim)",
                  }}
                >
                  {statLabel(t, stat)}
                  {boosted ? " ▲" : lowered ? " ▼" : ""}
                </div>
                <div
                  className="font-semibold tabular-nums"
                  style={{
                    color: boosted
                      ? "var(--success)"
                      : lowered
                        ? "var(--danger)"
                        : stat === "spe"
                          ? "var(--accent)"
                          : "var(--text)",
                  }}
                >
                  {final[stat]}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {mega && selected && (
        <div
          className="flex items-center gap-2 rounded-lg border px-2 py-1.5"
          style={{ borderColor: "var(--accent)", backgroundColor: "var(--accent-soft)" }}
        >
          <PokemonSprite
            url={mega.sprite_url}
            fallbackUrl={mega.sprite_fallback_url}
            homeUrl={mega.home_sprite_url}
            name={mega.name}
            size={36}
          />
          <div className="min-w-0">
            <div className="text-[11px] font-semibold" style={{ color: "var(--accent)" }}>
              {t("team_builder.mega_preview")}: {mega.name}
            </div>
            <div className="flex flex-wrap items-center gap-1 text-[9px]" style={{ color: "var(--text-muted)" }}>
              {mega.types.map((type) => (
                <TypeBadge key={type} type={type} />
              ))}
              <span>{localize("ability", mega.abilities[0])}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
