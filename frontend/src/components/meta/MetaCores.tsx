import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown } from "lucide-react";
import { PokemonSprite } from "../pokemon/PokemonSprite";
import { showdownSpriteFor } from "../../lib/spriteUrl";
import { coresForSize, sortCores, withMinimumTeams, type CoreRow, type CoreSort } from "../../lib/meta/cores";
import type { SourceView } from "../../lib/types";

interface Props {
  views: SourceView[];
  onSelectSpecies?: (species: string) => void;
}

const MIN_TEAMS = 5;
const PAGE = 12;

function winRateColor(value: number | null | undefined): string {
  if (value == null) return "var(--text-dim)";
  if (value >= 51) return "var(--success, #22c55e)";
  if (value <= 49) return "var(--danger, #ef4444)";
  return "var(--text)";
}

/** Cores side by side: each source keeps its own population and sample. */
export function MetaCores({ views, onSelectSpecies }: Props) {
  const { t } = useTranslation();
  const all = useMemo<CoreRow[]>(
    () =>
      views.flatMap((view) =>
        view.cores.map((core) => ({
          ...core,
          size: core.members.length,
          sourceId: view.provenance.source,
        })),
      ),
    [views],
  );
  const sizes = useMemo(
    () => [...new Set(all.map((core) => core.size))].sort((a, b) => a - b),
    [all],
  );
  const [size, setSize] = useState<number | null>(null);
  const activeSize =
    size != null && sizes.includes(size) ? size : (sizes[0] ?? 2);
  const [sort, setSort] = useState<CoreSort>("usage");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const bySource = useMemo(() => {
    const map = new Map<string, CoreRow[]>();
    for (const core of all) {
      if (core.size !== activeSize) continue;
      const list = map.get(core.sourceId) ?? [];
      list.push(core);
      map.set(core.sourceId, list);
    }
    return map;
  }, [all, activeSize]);

  if (all.length === 0) {
    return (
      <div className="card text-sm" style={{ color: "var(--text-muted)" }}>
        {t("meta.no_cores")}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className="inline-flex overflow-hidden rounded-lg border"
          style={{ borderColor: "var(--border)" }}
          role="tablist"
          aria-label={t("meta.core_size")}
        >
          {sizes.map((value) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={activeSize === value}
              onClick={() => setSize(value)}
              className="h-8 px-3 text-xs font-semibold transition-colors"
              style={{
                backgroundColor:
                  activeSize === value ? "var(--accent-soft)" : "transparent",
                color:
                  activeSize === value ? "var(--accent)" : "var(--text-muted)",
              }}
            >
              {value}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-[11px]" style={{ color: "var(--text-muted)" }}>
          {t("meta.sort")}
          <select
            className="input h-8 text-xs"
            value={sort}
            onChange={(event) => setSort(event.target.value as CoreSort)}
          >
            <option value="usage">{t("meta.sort_usage")}</option>
            <option value="win_rate">{t("meta.sort_win_rate")}</option>
            <option value="top8">{t("meta.sort_top8")}</option>
            <option value="score">{t("meta.sort_score")}</option>
          </select>
        </label>
      </div>

      {[...bySource.entries()].map(([sourceId, cores]) => {
        const sorted = sortCores(withMinimumTeams(cores, MIN_TEAMS), sort);
        const visible = expanded[sourceId] ? sorted : sorted.slice(0, PAGE);
        const view = views.find((v) => v.provenance.source === sourceId);
        return (
          <section key={sourceId} className="card space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-sm font-semibold" style={{ color: "var(--text)" }}>
                {t(`sources.name_${sourceId}`)}
              </h3>
              <span className="text-[10px]" style={{ color: "var(--text-dim)" }}>
                {view?.provenance.declared_regulation ?? t("sources.unknown_regulation")}
                {view?.provenance.teams
                  ? ` · ${t("sources.teams", { count: view.provenance.teams })}`
                  : ""}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
              {visible.map((core) => (
                <article
                  key={`${sourceId}-${core.members.join("|")}`}
                  className="rounded-lg border p-2"
                  style={{
                    borderColor: "var(--border)",
                    backgroundColor: "var(--bg-elev)",
                  }}
                >
                  <div className="flex flex-wrap items-center gap-1">
                    {core.members.map((member) => (
                      <button
                        key={member}
                        type="button"
                        className="flex items-center gap-1 rounded-md px-1 py-0.5 text-[11px] hover:bg-[var(--bg-elev-strong)]"
                        style={{ color: "var(--text)" }}
                        onClick={() => onSelectSpecies?.(member)}
                        title={member}
                      >
                        <PokemonSprite
                          url={showdownSpriteFor(member)}
                          name={member}
                          size={24}
                          variant="pixel"
                        />
                        <span className="max-w-[7.5rem] truncate">{member}</span>
                      </button>
                    ))}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px]">
                    <span style={{ color: "var(--accent)" }}>
                      <strong>{core.usage_percent.toFixed(1)}%</strong>{" "}
                      {t("meta.usage")}
                    </span>
                    {core.win_rate != null && (
                      <span style={{ color: winRateColor(core.win_rate) }}>
                        {t("meta.win_rate")} {core.win_rate.toFixed(1)}%
                      </span>
                    )}
                    {core.top8 != null && (
                      <span style={{ color: "var(--text-muted)" }}>
                        {t("meta.top8")} {core.top8}
                      </span>
                    )}
                    {core.score != null && (
                      <span style={{ color: "var(--text-muted)" }}>
                        {t("meta.score")} {core.score.toFixed(1)}
                      </span>
                    )}
                    {core.teams > 0 && (
                      <span style={{ color: "var(--text-dim)" }}>
                        {t("sources.teams", { count: core.teams })}
                      </span>
                    )}
                  </div>
                </article>
              ))}
            </div>
            {sorted.length > PAGE && (
              <button
                type="button"
                className="btn-ghost h-8 text-[11px]"
                onClick={() =>
                  setExpanded((prev) => ({ ...prev, [sourceId]: !prev[sourceId] }))
                }
              >
                <ChevronDown
                  size={12}
                  className="mr-1 transition-transform"
                  style={{
                    transform: expanded[sourceId] ? "rotate(180deg)" : undefined,
                  }}
                />
                {expanded[sourceId] ? t("common.see_less") : t("common.see_more")}
              </button>
            )}
          </section>
        );
      })}
    </div>
  );
}
