import { useEffect, useMemo, useState } from "react";
import { useCollectionStore } from "../stores/collectionStore";
import { Link } from "react-router-dom";
import { useOwnedSpecies } from "../hooks/useOwnedSpecies";
import { isOwned } from "../lib/collection";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { SegmentedControl } from "../components/ui/FormControls";
import { Loader2, Trophy } from "lucide-react";
import { ipc } from "../lib/ipc";
import { queryKeys } from "../lib/queryKeys";
import {
  ALL_TYPES,
  canonicalSpeciesId,
  generationOf,
  type Pokemon,
  type PokemonType,
} from "../lib/types";
import { PokemonCard } from "../components/pokemon/PokemonCard";
import { PanelLoading } from "../components/ui/PanelLoading";
import { SearchSelect } from "../components/ui/SearchSelect";
import { MultiTypeSelect } from "../components/ui/MultiTypeSelect";
import { typeLabel } from "../lib/labels";
import { sortPokedex } from "../lib/pokedexSort";
import { useRegulationCatalog } from "../hooks/useRegulationCatalog";
import { defensiveMultiplier, offensiveCoverage } from "../lib/typeChart";
import { cn } from "../lib/cn";
import { useDashboardStore } from "../stores/dashboardStore";
import { usePokedexStore, type PokedexSort } from "../stores/pokedexStore";
import { useLocalize } from "../hooks/useTranslations";
import { useLearnsetsIndex } from "../hooks/useLearnsetsIndex";
import { useMoveSummary } from "../hooks/useMoveCatalog";
import { MoveCategoryIcon } from "../components/pokemon/MoveCategoryIcon";
import { TypeBadge } from "../components/pokemon/TypeBadge";

const ALL_GENERATIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

function canonicalKey(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, "");
}

const SORTS: { value: PokedexSort; key: string }[] = [
  { value: "regulation", key: "pokedex.sort_regulation" },
  { value: "usage", key: "pokedex.sort_usage" },
  { value: "generation", key: "pokedex.sort_generation" },
  { value: "alphabetical", key: "pokedex.sort_alphabetical" },
];

export function Pokedex() {
  const { t } = useTranslation();
  const localize = useLocalize();
  const [query, setQuery] = useState("");
  const [type, setType] = useState<PokemonType | "">("");
  const [ability, setAbility] = useState<string | null>(null);
  const [move, setMove] = useState<string | null>(null);
  const [generation, setGeneration] = useState<number | "">("");
  const [weakAgainst, setWeakAgainst] = useState<PokemonType[]>([]);
  const [strongAgainst, setStrongAgainst] = useState<PokemonType[]>([]);
  const { owned } = useOwnedSpecies();
  // "Mi caja" is a tab of the Pokédex (0.10.0): same filters, only owned.
  const onlyBox = useCollectionStore((s) => s.pokedexView) === "box";
  const setTab = useCollectionStore((s) => s.setPokedexView);
  const setOnlyBuildable = useCollectionStore((s) => s.setOnlyBuildable);
  const moveSummary = useMoveSummary();
  const sort = usePokedexStore((s) => s.sort);
  const setSort = usePokedexStore((s) => s.setSort);
  const [sorting, setSorting] = useState(false);
  const [pendingSort, setPendingSort] = useState<PokedexSort | null>(null);
  const dashboardFormat = useDashboardStore((s) => s.format);
  // "Reg. actual" always means the regulation in force, even when Novedades
  // is pinned to an archived set.
  const { active } = useRegulationCatalog();
  const byRegulation = sort === "regulation";
  const format =
    byRegulation && active ? (active.id as typeof dashboardFormat) : dashboardFormat;

  const { data, isLoading, isError } = useQuery({
    queryKey: queryKeys.pokedex.search(query, type || undefined),
    queryFn: () =>
      ipc.searchPokemon(query || undefined, (type || undefined) as PokemonType | undefined),
  });

  const { data: meta } = useQuery({
    queryKey: queryKeys.meta(format),
    queryFn: () => ipc.getMetaStats(format),
  });

  const allowedSpecies = useQuery({
    queryKey: queryKeys.allowedSpecies(format),
    queryFn: () => ipc.getAllowedSpecies(format),
    staleTime: Infinity,
    enabled: byRegulation && Boolean(active),
  });
  const allowedKeys = useMemo(
    () =>
      allowedSpecies.data
        ? new Set(allowedSpecies.data.map(canonicalSpeciesId))
        : null,
    [allowedSpecies.data],
  );

  const { data: allMoves = [], isLoading: movesLoading } = useQuery({
    queryKey: queryKeys.moves.all,
    queryFn: () => ipc.listMoves(),
    staleTime: 24 * 60 * 60 * 1000,
  });

  const { data: learnsetsIndex } = useLearnsetsIndex();

  useEffect(() => {
    if (!pendingSort) return;
    // Paint the spinner first. Sorting is cheap; rendering the whole card grid
    // is not, so the deferred store update gives the loading state a frame.
    const timer = window.setTimeout(() => {
      setSort(pendingSort);
      setPendingSort(null);
    }, 80);
    return () => window.clearTimeout(timer);
  }, [pendingSort, setSort]);

  useEffect(() => {
    if (!sorting || pendingSort) return;
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setSorting(false));
    });
    return () => {
      cancelAnimationFrame(first);
      if (second) cancelAnimationFrame(second);
    };
  }, [pendingSort, sort, sorting]);

  const changeSort = (next: PokedexSort) => {
    if (next === sort) return;
    setSorting(true);
    setPendingSort(next);
  };

  const usageMap = useMemo(() => {
    const m = new Map<string, number>();
    if (meta) {
      for (const p of meta.pokemon) {
        m.set(canonicalKey(p.species), p.usage_percent);
      }
    }
    return m;
  }, [meta]);

  const allAbilities = useMemo(() => {
    const set = new Set<string>();
    for (const p of data ?? []) {
      for (const a of p.abilities) set.add(a);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [data]);

  const speciesLearningMove = useMemo(() => {
    if (!move || !learnsetsIndex) return null;
    const moveId = canonicalKey(move);
    const list = learnsetsIndex[moveId];
    if (!list) return new Set<string>();
    return new Set(list);
  }, [move, learnsetsIndex]);

  const filtered = useMemo(() => {
    const list = data ?? [];
    return list.filter((p) => {
      if (ability && !p.abilities.includes(ability)) return false;
      if (speciesLearningMove && !speciesLearningMove.has(p.id)) return false;
      if (generation !== "" && generationOf(p.num) !== generation) return false;
      if (onlyBox && !isOwned(p.name, owned)) return false;
      if (weakAgainst.length > 0) {
        const anyWeak = weakAgainst.some(
          (ty) => defensiveMultiplier(p.types, ty) > 1,
        );
        if (!anyWeak) return false;
      }
      if (strongAgainst.length > 0) {
        const coverage = offensiveCoverage(p.types).weakTo;
        const anyStrong = strongAgainst.some((ty) => coverage.includes(ty));
        if (!anyStrong) return false;
      }
      return true;
    });
  }, [data, ability, speciesLearningMove, generation, weakAgainst, strongAgainst, onlyBox, owned]);

  const sorted = useMemo(
    () => sortPokedex(filtered, sort, usageMap, allowedKeys),
    [filtered, sort, usageMap, allowedKeys],
  );
  const regulationLoading = byRegulation && !allowedKeys;

  const grouped = useMemo(() => {
    if (sort !== "generation") return null;
    const groups = new Map<number, Pokemon[]>();
    for (const p of sorted) {
      const gen = generationOf(p.num);
      if (!groups.has(gen)) groups.set(gen, []);
      groups.get(gen)!.push(p);
    }
    return Array.from(groups.entries()).sort((a, b) => a[0] - b[0]);
  }, [sorted, sort]);

  const hasActiveFilter =
    query ||
    type ||
    ability ||
    move ||
    generation !== "" ||
    weakAgainst.length > 0 ||
    strongAgainst.length > 0;

  const clearAll = () => {
    setQuery("");
    setType("");
    setAbility(null);
    setMove(null);
    setGeneration("");
    setWeakAgainst([]);
    setStrongAgainst([]);
  };

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div className="space-y-2">
          <h1 className="text-2xl font-bold">{t("pokedex.title")}</h1>
          <SegmentedControl<"all" | "box">
            value={onlyBox ? "box" : "all"}
            onChange={setTab}
            label={t("pokedex.tabs_label")}
            options={[
              { value: "all", label: t("pokedex.tab_all") },
              { value: "box", label: t("pokedex.tab_box", { count: owned.size }) },
            ]}
          />
          <p className="text-xs" style={{ color: "var(--text-dim)" }}>
            {onlyBox
              ? t("pokedex.box_summary", { count: sorted.length })
              : t("pokedex.results_count", { count: sorted.length })}
          </p>
        </div>
        {onlyBox && owned.size > 0 && (
          <Link to="/top-teams" onClick={() => setOnlyBuildable(true)} className="btn-primary h-8 text-xs">
            <Trophy size={14} className="mr-1" />
            {t("box.buildable_teams")}
          </Link>
        )}
        {hasActiveFilter && (
          <button type="button" className="btn-ghost h-8 text-xs" onClick={clearAll}>
            {t("pokedex.clear_filters")}
          </button>
        )}
      </header>

      <div className="card space-y-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="label">{t("pokedex.filter_name")}</label>
            <input
              className="input mt-1"
              placeholder={t("pokedex.placeholder")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div>
            <label className="label">{t("pokedex.filter_type")}</label>
            <SearchSelect<PokemonType>
              value={type || null}
              options={ALL_TYPES}
              onChange={(ty) => setType(ty ?? "")}
              getOptionLabel={(ty) => typeLabel(t, ty)}
              getOptionKey={(ty) => ty}
              placeholder={t("common.all_types")}
              allowClear
              triggerClassName="h-9"
              className="mt-1"
            />
          </div>
          <div>
            <label className="label">{t("pokedex.filter_generation")}</label>
            <select
              className="input mt-1"
              value={generation}
              onChange={(e) =>
                setGeneration(e.target.value === "" ? "" : Number(e.target.value))
              }
            >
              <option value="">{t("pokedex.filter_generation_placeholder")}</option>
              {ALL_GENERATIONS.map((g) => (
                <option key={g} value={g}>
                  {t("pokedex.generation_label", { n: g })}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">{t("pokedex.filter_ability")}</label>
            <SearchSelect<string>
              value={ability}
              options={allAbilities}
              onChange={(a) => setAbility(a)}
              getOptionLabel={(a) => localize("ability", a)}
              placeholder={t("pokedex.filter_ability_placeholder")}
              className="mt-1"
            />
          </div>
          <div>
            <label className="label">{t("pokedex.filter_move")}</label>
            <SearchSelect<string>
              value={move}
              options={allMoves}
              loading={movesLoading}
              onChange={(m) => setMove(m)}
              getOptionLabel={(m) => localize("move", m)}
              placeholder={t("pokedex.filter_move_placeholder")}
              renderOption={(m) => {
                const s = moveSummary(m);
                return (
                  <span className="flex min-w-0 flex-1 items-center gap-2">
                    <span className="truncate">{localize("move", m)}</span>
                    {s && (
                      <>
                        <TypeBadge type={s.type_} />
                        <MoveCategoryIcon category={s.category} />
                      </>
                    )}
                  </span>
                );
              }}
              className="mt-1"
            />
          </div>
        </div>

        <div>
          <label className="label">{t("pokedex.filter_weak_against")}</label>
          <p className="mt-0.5 text-[10px]" style={{ color: "var(--text-dim)" }}>
            {t("pokedex.filter_weak_against_help")}
          </p>
          <div className="mt-2">
            <MultiTypeSelect
              value={weakAgainst}
              onChange={setWeakAgainst}
              excludeStellar
            />
          </div>
        </div>

        <div>
          <label className="label">{t("pokedex.filter_strong_against")}</label>
          <p className="mt-0.5 text-[10px]" style={{ color: "var(--text-dim)" }}>
            {t("pokedex.filter_strong_against_help")}
          </p>
          <div className="mt-2">
            <MultiTypeSelect
              value={strongAgainst}
              onChange={setStrongAgainst}
              excludeStellar
            />
          </div>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <SegmentedControl<PokedexSort>
              value={sort}
              onChange={changeSort}
              options={SORTS.map((s) => ({
                value: s.value,
                label: t(s.key, { code: active?.code ?? "" }),
              }))}
              label={t("pokedex.sort_title")}
            />
          </div>

        </div>
      </div>

      {hasActiveFilter && (
        <div className="flex flex-wrap gap-1.5">
          {query && (
            <span className="rounded-full border px-2 py-1 text-[10px]" style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}>
              {t("pokedex.filter_name")}: {query}
            </span>
          )}
          {type && (
            <span className="rounded-full border px-2 py-1 text-[10px]" style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}>
              {t("pokedex.filter_type")}: {typeLabel(t, type)}
            </span>
          )}
          {ability && (
            <span className="rounded-full border px-2 py-1 text-[10px]" style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}>
              {localize("ability", ability)}
            </span>
          )}
          {move && (
            <span className="rounded-full border px-2 py-1 text-[10px]" style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}>
              {localize("move", move)}
            </span>
          )}
          {generation !== "" && (
            <span className="rounded-full border px-2 py-1 text-[10px]" style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}>
              {t("pokedex.generation_label", { n: generation })}
            </span>
          )}
          {weakAgainst.length > 0 && (
            <span className="rounded-full border px-2 py-1 text-[10px]" style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}>
              {t("pokedex.filter_weak_against")}: {weakAgainst.map((entry) => typeLabel(t, entry)).join(", ")}
            </span>
          )}
          {strongAgainst.length > 0 && (
            <span className="rounded-full border px-2 py-1 text-[10px]" style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}>
              {t("pokedex.filter_strong_against")}: {strongAgainst.map((entry) => typeLabel(t, entry)).join(", ")}
            </span>
          )}
        </div>
      )}

      {isLoading && (
        <div className="card">
          <PanelLoading variant="cards" rows={6} />
        </div>
      )}
      {isError && (
        <div className="card" style={{ color: "var(--danger)" }}>
          {t("common.error")}
        </div>
      )}
      {data && onlyBox && owned.size === 0 && (
        <div className="card space-y-2 text-sm" style={{ color: "var(--text-muted)" }} data-testid="box-empty">
          <p className="font-semibold" style={{ color: "var(--text)" }}>
            {t("box.empty_title")}
          </p>
          <p>{t("box.empty_body")}</p>
        </div>
      )}
      {data && sorted.length === 0 && !regulationLoading && !(onlyBox && owned.size === 0) && (
        <div className="card" style={{ color: "var(--text-muted)" }}>
          {t("common.empty")}
        </div>
      )}

      <div className="relative" aria-busy={sorting || regulationLoading}>
        <div
          className={cn(
            "transition-opacity duration-150",
            sorting && "pointer-events-none opacity-30",
          )}
        >
          {grouped ? (
            <div className="space-y-6">
              {grouped.map(([gen, list]) => (
                <section key={gen}>
                  <h2
                    className="mb-2 text-xs font-semibold uppercase tracking-wide"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {t("pokedex.gen_header", { n: gen })}
                  </h2>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                    {list.map((p) => (
                      <PokemonCard
                        key={p.id}
                        pokemon={p}
                        usage={usageMap.get(canonicalKey(p.name))}
                      />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              {sorted.map((p) => (
                <PokemonCard key={p.id} pokemon={p} usage={usageMap.get(canonicalKey(p.name))} />
              ))}
            </div>
          )}
        </div>

        {(sorting || regulationLoading) && (
          <div
            className="pointer-events-none absolute inset-x-0 top-8 z-10 flex justify-center"
            role="status"
            aria-live="polite"
            data-testid="pokedex-sorting"
          >
            <span
              className="inline-flex items-center gap-2 rounded-xl border px-4 py-3 shadow-xl"
              style={{
                backgroundColor: "var(--bg-elev)",
                borderColor: "var(--border)",
                color: "var(--text-muted)",
              }}
            >
              <Loader2
                size={18}
                className="animate-spin"
                style={{ color: "var(--accent)" }}
              />
              <span className="text-xs">{t("common.loading")}</span>
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
