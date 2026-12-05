import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  BarChart3,
  CalendarRange,
  Check,
  ChevronDown,
  Database,
  ExternalLink,
  Grid2x2,
  LayoutGrid,
  Loader2,
  RefreshCw,
  RotateCcw,
  Target,
  TrendingUp,
  Trophy,
} from "lucide-react";
import { ipc } from "../lib/ipc";
import { queryKeys } from "../lib/queryKeys";
import { formatDate } from "../lib/formatDate";
import { dataDay, defaultRangeFor } from "../lib/regulations";
import { clampDataRange } from "../lib/dateModel";
import { DateModelCard } from "../components/dashboard/DateModelCard";
import { openExternal } from "../lib/openExternal";
import { UsageBarChart, type UsageBarItem } from "../components/charts/UsageBarChart";
import { UsageGridView } from "../components/charts/UsageGridView";
import { UsageTreemap } from "../components/charts/UsageTreemap";
import { UsageTierList } from "../components/charts/UsageTierList";
import { MetaMap } from "../components/charts/MetaMap";
import { buildMetaMapPointsFromUsage } from "../lib/metaMap";
import { SourceSelector } from "../components/ui/SourceSelector";
import { cn } from "../lib/cn";
import { TopList } from "../components/charts/TopList";
import { buildEntityUsers } from "../lib/entityUsers";
import { TrendingCard } from "../components/charts/TrendingCard";
import { WeeklyTrendsCard } from "../components/charts/WeeklyTrendsCard";
import { FormatSelector } from "../components/ui/FormatSelector";
import { XCard } from "../components/dashboard/XCard";
import {
  METRICS_PANEL_IDS,
  useDashboardStore,
  type MetricsPanelId,
} from "../stores/dashboardStore";
import { useRegulationCatalog } from "../hooks/useRegulationCatalog";
import { usePokedexStore } from "../stores/pokedexStore";
import { useLongLoadingHint } from "../hooks/useLoadingHint";
import { useIsMobile } from "../hooks/useIsMobile";
import { PanelBoard, type PanelBoardItem } from "../components/layout/PanelBoard";
import { PanelLoading } from "../components/ui/PanelLoading";
import { MetaCores } from "../components/meta/MetaCores";
import { MetaSourcesCompare } from "../components/meta/MetaSourcesCompare";
import { DataProcessingCard } from "../components/meta/DataProcessingCard";
import { ProvenanceRow } from "../components/meta/ProvenanceRow";
import { TopPokemonTable } from "../components/meta/TopPokemonTable";

function canonicalSpeciesId(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, "");
}

const EXTERNAL_SITES: { name: string; url: string }[] = [
  { name: "infovgc", url: "https://infovgc.com/meta" },
  { name: "MetaVGC", url: "https://metavgc.com/cores" },
  { name: "Labmaus", url: "https://labmaus.net/" },
  { name: "Pikalytics", url: "https://www.pikalytics.com/" },
  { name: "PokéBase", url: "https://pokebase.app/pokemon-champions/tournaments" },
  { name: "Pokémon Zone", url: "https://www.pokemon-zone.com/champions/tournaments/" },
  { name: "PokéData", url: "https://www.pokedata.ovh/standings2/" },
  { name: "Champions Lab", url: "https://championslab.xyz/" },
  { name: "Munchstats", url: "https://munchstats.com/" },
];

type MetaTab = "usage" | "cores" | "compare" | "processing";

const META_TABS: { id: MetaTab; labelKey: string; icon: typeof BarChart3 }[] = [
  { id: "usage", labelKey: "meta.tab_usage", icon: BarChart3 },
  { id: "cores", labelKey: "meta.tab_cores", icon: LayoutGrid },
  { id: "compare", labelKey: "meta.tab_compare", icon: Database },
  { id: "processing", labelKey: "meta.tab_processing", icon: CalendarRange },
];

export function Meta() {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const format = useDashboardStore((s) => s.format);
  const favoriteFormat = useDashboardStore((s) => s.favoriteFormat);
  const setFormat = useDashboardStore((s) => s.setFormat);
  const setFavoriteFormat = useDashboardStore((s) => s.setFavoriteFormat);
  const topPokemonView = useDashboardStore((s) => s.topPokemonView);
  const setTopPokemonView = useDashboardStore((s) => s.setTopPokemonView);
  const sourceFilter = useDashboardStore((s) => s.sourceFilter);
  const setSourceFilter = useDashboardStore((s) => s.setSourceFilter);
  const favoriteSource = useDashboardStore((s) => s.favoriteSource);
  const setFavoriteSource = useDashboardStore((s) => s.setFavoriteSource);
  const metricsRows = useDashboardStore((s) => s.metricsRows);
  const metricsPanels = useDashboardStore((s) => s.metricsPanels);
  const setMetricsRows = useDashboardStore((s) => s.setMetricsRows);
  const setMetricsCollapsed = useDashboardStore((s) => s.setMetricsCollapsed);
  const setAllMetricsCollapsed = useDashboardStore((s) => s.setAllMetricsCollapsed);
  const resetMetricsLayout = useDashboardStore((s) => s.resetMetricsLayout);
  const openDetail = usePokedexStore((s) => s.openDetail);
  const openSpecies = (species: string) => openDetail(canonicalSpeciesId(species));
  const isMobile = useIsMobile();

  const [tab, setTab] = useState<MetaTab>("usage");
  const { options: formatOptions, regulations } = useRegulationCatalog();
  const selectedRegulation =
    regulations.find((regulation) => regulation.id === format) ?? null;
  const defaultRange = selectedRegulation ? defaultRangeFor(selectedRegulation) : null;
  const storedDateRange = useDashboardStore((s) => s.dateRanges[format]);
  const setStoredDateRange = useDashboardStore((s) => s.setDateRange);
  const dateRange = storedDateRange ?? defaultRange;
  const setDateRange = (range: { from: string; to: string } | null) =>
    setStoredDateRange(format, range);
  const isCustomRange =
    Boolean(dateRange && defaultRange) &&
    (dateRange!.from !== defaultRange!.from || dateRange!.to !== defaultRange!.to);
  const todayIso = new Date().toISOString().slice(0, 10);
  const regulationStart = dataDay(selectedRegulation?.start_at, "start") ?? todayIso;
  const [showDates, setShowDates] = useState(false);
  const seasonName = selectedRegulation?.active_season?.name ?? null;

  const overviewQuery = useQuery({
    queryKey: queryKeys.metaOverview(format, undefined, null, dateRange?.from, dateRange?.to),
    queryFn: () =>
      ipc.getMetaOverview(
        format,
        undefined,
        null,
        dateRange?.from,
        dateRange?.to,
      ),
  });
  const transition = useQuery({
    queryKey: queryKeys.regulationTransition,
    queryFn: () => ipc.getRegulationTransition(),
    staleTime: 5 * 60 * 1000,
  });

  const overview = overviewQuery.data;
  const data = overview?.snapshot;
  const { isFetching, isLoading } = overviewQuery;
  const activeView = sourceFilter
    ? overview?.sources.find((v) => v.provenance.source === sourceFilter)
    : undefined;
  const activeUsage = activeView?.usage ?? data?.pokemon ?? [];
  const activeSources = activeView ? [activeView.provenance] : (data?.sources ?? []);
  const activeSourceLabel = sourceFilter ?? data?.primary_source ?? null;

  const analyzedRange = clampDataRange(data?.from_date, data?.to_date);
  const POKE_INITIAL = 10;
  const POKE_PAGE = 10;
  const [pokeVisible, setPokeVisible] = useState(POKE_INITIAL);
  const topPokemon = activeUsage.slice(0, pokeVisible);
  const chartPokemon: UsageBarItem[] = topPokemon.map((p) => ({
    name: p.species,
    usage_percent: p.usage_percent,
    count: p.count,
    sprite_url: p.sprite_url,
    sprite_fallback_url: p.sprite_fallback_url,
    home_sprite_url: p.home_sprite_url,
    tier: p.tier,
    meta_score: p.meta_score,
    win_rate: p.win_rate,
    id: p.species,
  }));
  const tierPokemon: UsageBarItem[] = activeUsage.map((p) => ({
    name: p.species,
    usage_percent: p.usage_percent,
    count: p.count,
    sprite_url: p.sprite_url,
    sprite_fallback_url: p.sprite_fallback_url,
    home_sprite_url: p.home_sprite_url,
    tier: p.tier,
    meta_score: p.meta_score,
    win_rate: p.win_rate,
    id: p.species,
  }));
  const metaMapPoints = useMemo(
    () => buildMetaMapPointsFromUsage(activeUsage),
    [activeUsage],
  );
  const handleBarClick = (item: UsageBarItem) => openSpecies(String(item.id));

  const showMetaSkeleton = isFetching && !data;
  const isLoadingMeta = isLoading || showMetaSkeleton;
  const showMetaHint = useLongLoadingHint(isLoadingMeta);
  const showMetaPatience = useLongLoadingHint(isLoadingMeta, 60_000);
  const [justRefreshed, setJustRefreshed] = useState(false);
  const wasFetchingRef = useRef(false);
  useEffect(() => {
    if (wasFetchingRef.current && !isFetching) {
      setJustRefreshed(true);
      const id = window.setTimeout(() => setJustRefreshed(false), 2000);
      return () => window.clearTimeout(id);
    }
    wasFetchingRef.current = isFetching;
  }, [isFetching]);

  const THIN_DATA_TEAMS = 200;
  const isThinData =
    data !== undefined && data.teams_analyzed > 0 && data.teams_analyzed < THIN_DATA_TEAMS;
  const topItems = data?.top_items ?? [];
  const topMoves = data?.top_moves ?? [];
  const topAbilities = data?.top_abilities ?? [];
  const itemUsers = useMemo(
    () => buildEntityUsers(activeUsage, "top_items"),
    [activeUsage],
  );
  const moveUsers = useMemo(
    () => buildEntityUsers(activeUsage, "top_moves"),
    [activeUsage],
  );
  const abilityUsers = useMemo(
    () => buildEntityUsers(activeUsage, "top_abilities"),
    [activeUsage],
  );

  const metricsItems: Record<MetricsPanelId, PanelBoardItem> = {
    top_pokemon: { label: t("dashboard.top_pokemon"), icon: <BarChart3 size={12} /> },
    trending: { label: t("dashboard.panel_trending"), icon: <TrendingUp size={12} /> },
    top_entities: { label: t("dashboard.panel_top_entities"), icon: <LayoutGrid size={12} /> },
    external_sources: { label: t("dashboard.external_sources"), icon: <ExternalLink size={12} /> },
  };

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["meta-overview"] });
    void qc.invalidateQueries({ queryKey: ["meta"] });
    void qc.invalidateQueries({ queryKey: queryKeys.regulationTransition });
  };

  const updateRange = (patch: Partial<{ from: string; to: string }>) => {
    if (!dateRange) return;
    const next = { ...dateRange, ...patch };
    if (next.from > next.to) {
      if (patch.from) next.to = next.from;
      else next.from = next.to;
    }
    setDateRange(next);
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">{t("meta.title")}</h1>
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            {t("meta.subtitle")}
          </p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <FormatSelector
            value={format}
            favorite={favoriteFormat}
            options={formatOptions}
            onChange={setFormat}
            onFavoriteChange={setFavoriteFormat}
            className="w-full sm:w-64"
          />
          {tab === "usage" && (
            <>
              <SourceSelector
                value={sourceFilter}
                onChange={setSourceFilter}
                sources={data?.sources ?? []}
                favorite={favoriteSource}
                onFavoriteChange={setFavoriteSource}
                className="w-full sm:w-64"
              />
              {!isMobile && (
                <button
                  className="btn-ghost h-10"
                  disabled={isFetching}
                  onClick={refresh}
                >
                  {isFetching ? (
                    <Loader2 size={14} className="mr-1 animate-spin" />
                  ) : justRefreshed ? (
                    <Check size={14} className="mr-1" style={{ color: "var(--accent)" }} />
                  ) : (
                    <RefreshCw size={14} className="mr-1" />
                  )}
                  {isFetching
                    ? t("dashboard.refreshing")
                    : justRefreshed
                      ? t("dashboard.refreshed")
                      : t("dashboard.refresh")}
                </button>
              )}
            </>
          )}
        </div>
      </header>

      <div
        role="tablist"
        aria-label={t("meta.tabs")}
        className="inline-flex max-w-full flex-wrap rounded-xl border p-1"
        style={{ borderColor: "var(--border)", backgroundColor: "var(--bg-elev)" }}
      >
        {META_TABS.map(({ id, labelKey, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className="flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors"
            style={{
              backgroundColor: tab === id ? "var(--accent-soft)" : "transparent",
              color: tab === id ? "var(--accent)" : "var(--text-muted)",
            }}
          >
            <Icon size={14} />
            {t(labelKey)}
          </button>
        ))}
      </div>

      {tab !== "processing" && selectedRegulation && defaultRange && dateRange && (
        <section className="card card-hero space-y-3">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
              >
                <CalendarRange size={15} />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold" style={{ color: "var(--text)" }}>
                    {t("dashboard.date_range")}
                  </span>
                  {seasonName && (
                    <span
                      className="rounded-full border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide"
                      style={{ borderColor: "var(--accent)", color: "var(--accent)" }}
                      title={t("feed.data_days_hint")}
                    >
                      {seasonName}
                    </span>
                  )}
                  {isCustomRange && (
                    <span
                      className="rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide"
                      style={{
                        backgroundColor: "color-mix(in srgb, var(--warning) 16%, transparent)",
                        color: "var(--warning)",
                      }}
                    >
                      {t("dashboard.custom_range")}
                    </span>
                  )}
                </div>
                <p className="truncate text-[10px]" style={{ color: "var(--text-dim)" }}>
                  {formatDate(dateRange.from, i18n.language)} →{" "}
                  {formatDate(dateRange.to, i18n.language)}
                </p>
                <p
                  className="flex flex-wrap items-center gap-1 text-[10px]"
                  style={{ color: "var(--text-muted)" }}
                  title={
                    analyzedRange
                      ? `${analyzedRange.from} — ${analyzedRange.to} (UTC)`
                      : t("dates.utc_note")
                  }
                >
                  <span className="font-semibold">{t("dates.data")}:</span>
                  <span>
                    {analyzedRange
                      ? `${formatDate(analyzedRange.from, i18n.language)} → ${formatDate(analyzedRange.to, i18n.language)}`
                      : t("dates.none")}
                  </span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label
                className="flex h-9 items-center gap-1.5 rounded-lg border px-2 transition-colors focus-within:border-[var(--accent)]"
                style={{ borderColor: "var(--border)", backgroundColor: "var(--bg)" }}
              >
                <span className="text-[9px] font-semibold uppercase tracking-wide" style={{ color: "var(--text-dim)" }}>
                  {t("dashboard.from")}
                </span>
                <input
                  type="date"
                  className="w-[7.4rem] bg-transparent text-xs outline-none"
                  style={{ color: "var(--text)" }}
                  value={dateRange.from}
                  min={regulationStart}
                  max={todayIso}
                  onChange={(event) => updateRange({ from: event.target.value })}
                  aria-label={t("dashboard.from")}
                />
              </label>
              <span className="text-[10px]" style={{ color: "var(--text-dim)" }}>→</span>
              <label
                className="flex h-9 items-center gap-1.5 rounded-lg border px-2 transition-colors focus-within:border-[var(--accent)]"
                style={{ borderColor: "var(--border)", backgroundColor: "var(--bg)" }}
              >
                <span className="text-[9px] font-semibold uppercase tracking-wide" style={{ color: "var(--text-dim)" }}>
                  {t("dashboard.to")}
                </span>
                <input
                  type="date"
                  className="w-[7.4rem] bg-transparent text-xs outline-none"
                  style={{ color: "var(--text)" }}
                  value={dateRange.to}
                  min={dateRange.from}
                  max={todayIso}
                  onChange={(event) => updateRange({ to: event.target.value })}
                  aria-label={t("dashboard.to")}
                />
              </label>
              <button
                type="button"
                className="btn-ghost h-9 text-[11px]"
                disabled={!isCustomRange}
                onClick={() => setDateRange(defaultRange)}
              >
                <RotateCcw size={12} className="mr-1" />
                {seasonName
                  ? t("dashboard.reset_season", { season: seasonName })
                  : t("dashboard.reset_regulation")}
              </button>
              <button
                type="button"
                className="btn-ghost h-9 text-[11px]"
                onClick={() => setShowDates((value) => !value)}
                aria-expanded={showDates}
              >
                <ChevronDown size={12} className={cn("mr-1 transition-transform", showDates && "rotate-180")} />
                {showDates ? t("dates.hide") : t("dates.view")}
              </button>
            </div>
          </div>

          {showDates && (
            <DateModelCard
              info={selectedRegulation}
              dataRange={data ? { from: data.from_date, to: data.to_date } : null}
              variant="full"
            />
          )}

          {isCustomRange && (
            <p
              className="mt-2 flex items-start gap-1.5 rounded-lg border px-2.5 py-1.5 text-[10px]"
              style={{
                borderColor: "color-mix(in srgb, var(--warning) 35%, transparent)",
                backgroundColor: "color-mix(in srgb, var(--warning) 8%, transparent)",
                color: "var(--warning)",
              }}
            >
              <AlertTriangle size={12} className="mt-0.5 shrink-0" />
              {t("dashboard.range_warning", {
                season: seasonName ?? t("dashboard.range_regulation"),
              })}
            </p>
          )}
        </section>
      )}

      {tab === "usage" && (
        <>
          {isLoadingMeta && (
            <MetaSkeleton
              label={t("common.loading")}
              showHint={showMetaHint}
              showPatience={showMetaPatience}
            />
          )}
          {overviewQuery.isError && (
            <div className="card text-red-400">
              {t("common.error")}: {(overviewQuery.error as Error)?.message ?? "unknown"}
            </div>
          )}
          {data && data.pokemon.length === 0 && !isFetching && (
            <div className="card" style={{ color: "var(--text-muted)" }}>
              {t("dashboard.empty_format")}
            </div>
          )}
          {data && data.pokemon.length > 0 && (
            <PanelBoard
              rows={metricsRows}
              panelIds={METRICS_PANEL_IDS}
              items={metricsItems}
              prefs={metricsPanels}
              onRowsChange={setMetricsRows}
              onToggle={setMetricsCollapsed}
              onAllCollapsed={setAllMetricsCollapsed}
              onReset={resetMetricsLayout}
              renderPanel={(panelId) => {
                if (panelId === "top_pokemon") {
                  return (
                    <section className="card">
                      <ProvenanceRow sources={activeSources} className="mb-2" />
                      {isThinData && (
                        <div
                          className="mb-2 rounded-md border px-3 py-2 text-[11px]"
                          style={{
                            borderColor: "var(--warning)",
                            color: "var(--warning)",
                            backgroundColor: "var(--bg-elev-strong)",
                          }}
                        >
                          {t("dashboard.thin_data", {
                            tournaments: data?.tournaments_used ?? 0,
                            teams: data?.teams_analyzed ?? 0,
                          })}
                        </div>
                      )}
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <h2 className="text-sm font-semibold" style={{ color: "var(--text)" }}>
                          {t("dashboard.top_pokemon")}
                        </h2>
                        <div
                          className="flex overflow-hidden rounded-md border"
                          style={{ borderColor: "var(--border)" }}
                          role="tablist"
                          aria-label={t("dashboard.chart_view")}
                        >
                          {(
                            [
                              { id: "bar", Icon: BarChart3, label: t("dashboard.chart_view_bar") },
                              { id: "grid", Icon: LayoutGrid, label: t("dashboard.chart_view_grid") },
                              { id: "treemap", Icon: Grid2x2, label: t("dashboard.chart_view_treemap") },
                              { id: "tier", Icon: Trophy, label: t("dashboard.chart_view_tier") },
                              { id: "map", Icon: Target, label: t("dashboard.chart_view_map") },
                            ] as const
                          ).map(({ id, Icon, label }) => (
                            <button
                              key={id}
                              type="button"
                              role="tab"
                              aria-selected={topPokemonView === id}
                              title={label}
                              onClick={() => setTopPokemonView(id)}
                              className={cn(
                                "flex h-7 w-8 items-center justify-center transition-colors",
                                topPokemonView === id
                                  ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                                  : "text-[var(--text-muted)] hover:bg-[var(--bg-elev-strong)]",
                              )}
                            >
                              <Icon size={14} />
                            </button>
                          ))}
                        </div>
                      </div>
                      {topPokemonView === "bar" && (
                        <UsageBarChart
                          data={chartPokemon}
                          height={Math.max(440, topPokemon.length * 48)}
                          onBarClick={handleBarClick}
                        />
                      )}
                      {topPokemonView === "grid" && (
                        <UsageGridView data={chartPokemon} onItemClick={handleBarClick} />
                      )}
                      {topPokemonView === "tier" && (
                        <UsageTierList data={tierPokemon} onItemClick={handleBarClick} />
                      )}
                      {topPokemonView === "treemap" && (
                        <UsageTreemap
                          data={chartPokemon}
                          height={Math.max(360, Math.min(560, topPokemon.length * 28))}
                          onItemClick={handleBarClick}
                        />
                      )}
                      {topPokemonView === "map" && (
                        <MetaMap
                          points={metaMapPoints}
                          height={460}
                          onSelect={openSpecies}
                        />
                      )}
                      {(activeUsage.length > pokeVisible || pokeVisible > POKE_INITIAL) && (
                        <div className="mt-3 flex justify-center gap-2">
                          {activeUsage.length > pokeVisible && (
                            <button
                              type="button"
                              className="btn-ghost text-xs"
                              onClick={() => setPokeVisible((n) => n + POKE_PAGE)}
                            >
                              {t("common.see_more")}
                            </button>
                          )}
                          {pokeVisible > POKE_INITIAL && (
                            <button
                              type="button"
                              className="btn-ghost text-xs"
                              onClick={() => setPokeVisible(POKE_INITIAL)}
                            >
                              {t("common.see_less")}
                            </button>
                          )}
                        </div>
                      )}
                      <div className="mt-4 border-t pt-3" style={{ borderColor: "var(--border)" }}>
                        <h3 className="mb-2 text-xs font-semibold" style={{ color: "var(--text-muted)" }}>
                          {t("meta.table_title")}
                        </h3>
                        <TopPokemonTable
                          rows={activeUsage}
                          primarySource={activeSourceLabel}
                          onSelect={openSpecies}
                          limit={100}
                        />
                      </div>
                    </section>
                  );
                }
                if (panelId === "trending") {
                  return (
                    <div className="space-y-2">
                      <ProvenanceRow sources={activeSources} />
                      <TrendingCard format={format} />
                      <WeeklyTrendsCard format={format} />
                    </div>
                  );
                }
                if (panelId === "top_entities") {
                  return (
                    <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                      <div className="card">
                        <ProvenanceRow sources={activeSources} className="mb-2" />
                        <h2
                          className="mb-3 text-sm font-semibold"
                          style={{ color: "var(--text)" }}
                          title={t("dashboard.base_b_tooltip")}
                        >
                          {t("dashboard.top_items")}
                        </h2>
                        <TopList data={topItems} limit={10} entityKind="item" users={itemUsers} />
                      </div>
                      <div className="card">
                        <ProvenanceRow sources={activeSources} className="mb-2" />
                        <h2
                          className="mb-3 text-sm font-semibold"
                          style={{ color: "var(--text)" }}
                          title={t("dashboard.base_b_tooltip")}
                        >
                          {t("dashboard.top_moves")}
                        </h2>
                        <TopList data={topMoves} limit={10} entityKind="move" users={moveUsers} />
                      </div>
                      <div className="card">
                        <ProvenanceRow sources={activeSources} className="mb-2" />
                        <h2
                          className="mb-3 text-sm font-semibold"
                          style={{ color: "var(--text)" }}
                          title={t("dashboard.base_b_tooltip")}
                        >
                          {t("dashboard.top_abilities")}
                        </h2>
                        <TopList data={topAbilities} limit={10} entityKind="ability" users={abilityUsers} />
                      </div>
                    </section>
                  );
                }
                return (
                  <section className="card">
                    <ProvenanceRow sources={activeSources} className="mb-2" />
                    <h2 className="mb-3 text-sm font-semibold" style={{ color: "var(--text)" }}>
                      {t("dashboard.external_sources")}
                    </h2>
                    <div className="mb-3 grid grid-cols-1 gap-2 md:grid-cols-2">
                      <XCard handle="VGCdata" url="https://x.com/VGCdata" />
                      <XCard handle="VGChampStats" url="https://x.com/VGChampStats" />
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                      {EXTERNAL_SITES.map((site) => (
                        <button
                          key={site.name}
                          type="button"
                          onClick={() => openExternal(site.url)}
                          className="btn-ghost flex items-center justify-center gap-1.5 text-xs"
                        >
                          <ExternalLink size={12} />
                          {site.name}
                        </button>
                      ))}
                    </div>
                  </section>
                );
              }}
            />
          )}
        </>
      )}

      {tab === "cores" && overview && (
        <MetaCores views={overview.sources} onSelectSpecies={openSpecies} />
      )}
      {tab === "compare" && overview && (
        <MetaSourcesCompare
          views={overview.sources}
          primarySource={data?.primary_source ?? null}
        />
      )}
      {tab === "processing" && overview && (
        <DataProcessingCard
          overview={overview}
          transition={transition.data}
          onRefresh={refresh}
          isFetching={isFetching}
        />
      )}
      {tab !== "usage" && isLoadingMeta && (
        <MetaSkeleton label={t("common.loading")} showHint={showMetaHint} />
      )}
    </div>
  );
}

function MetaSkeleton({
  label,
  showHint,
  showPatience,
}: {
  label: string;
  showHint?: boolean;
  showPatience?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <PanelLoading
      variant="chart"
      rows={8}
      label={label}
      hint={
        showPatience
          ? t("dashboard.loading_patience_hint")
          : showHint
            ? t("dashboard.loading_long_hint")
            : undefined
      }
    />
  );
}
