import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { TrendingDown, TrendingUp } from "lucide-react";
import { ipc } from "../../lib/ipc";
import { queryKeys } from "../../lib/queryKeys";
import { type Format, type TrendingPokemon } from "../../lib/types";
import { PokemonSprite } from "../pokemon/PokemonSprite";
import { PanelLoading } from "../ui/PanelLoading";
import { usePokedexStore } from "../../stores/pokedexStore";

const INITIAL_ROWS = 8;
const PAGE_ROWS = 8;

function canonicalSpeciesId(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function TrendingCard({ format }: { format: Format }) {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(INITIAL_ROWS);
  const { data, isLoading } = useQuery({
    queryKey: queryKeys.trending(format),
    queryFn: () => ipc.getTrending(format),
    staleTime: 30 * 60 * 1000,
  });

  const days = data?.window_days ?? 0;
  const title = t("dashboard.trending_title", { days });

  if (isLoading) {
    return (
      <section className="card">
        <h2 className="mb-3 text-sm font-semibold" style={{ color: "var(--text)" }}>
          {title}
        </h2>
        <PanelLoading variant="list" rows={6} compact />
      </section>
    );
  }

  if (!data || (data.rising.length === 0 && data.falling.length === 0)) {
    return (
      <section className="card">
        <h2 className="mb-3 text-sm font-semibold" style={{ color: "var(--text)" }}>
          {title}
        </h2>
        <p className="text-xs" style={{ color: "var(--text-dim)" }}>
          {t("dashboard.trending_empty")}
        </p>
      </section>
    );
  }

  const max = Math.max(data.rising.length, data.falling.length);
  const canShowMore = visible < max;
  const canShowLess = visible > INITIAL_ROWS;

  return (
    <section className="card">
      <h2 className="mb-3 text-sm font-semibold" style={{ color: "var(--text)" }}>
        {title}
      </h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <TrendingColumn
          title={t("dashboard.trending_rising")}
          direction="up"
          entries={data.rising}
          visible={visible}
        />
        <TrendingColumn
          title={t("dashboard.trending_falling")}
          direction="down"
          entries={data.falling}
          visible={visible}
        />
      </div>
      {(canShowMore || canShowLess) && (
        <div className="mt-3 flex justify-center gap-2">
          {canShowMore && (
            <button
              type="button"
              className="btn-ghost text-xs"
              onClick={() => setVisible((n) => n + PAGE_ROWS)}
            >
              {t("common.see_more")}
            </button>
          )}
          {canShowLess && (
            <button
              type="button"
              className="btn-ghost text-xs"
              onClick={() => setVisible(INITIAL_ROWS)}
            >
              {t("common.see_less")}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

function TrendingColumn({
  title,
  direction,
  entries,
  visible,
}: {
  title: string;
  direction: "up" | "down";
  entries: TrendingPokemon[];
  visible: number;
}) {
  const { t } = useTranslation();
  const openDetail = usePokedexStore((s) => s.openDetail);
  const rows = entries.slice(0, visible);
  const Icon = direction === "up" ? TrendingUp : TrendingDown;
  const accentColor = direction === "up" ? "#34d399" : "#f87171";

  if (entries.length === 0) {
    return (
      <div>
        <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold" style={{ color: accentColor }}>
          <Icon size={14} />
          <span>{title}</span>
        </div>
        <p className="text-xs" style={{ color: "var(--text-dim)" }}>
          —
        </p>
      </div>
    );
  }

  return (
    <div>
      <div
        className="mb-2 flex items-center gap-1.5 text-xs font-semibold"
        style={{ color: accentColor }}
      >
        <Icon size={14} />
        <span>{title}</span>
      </div>
      <ul className="space-y-1">
        {rows.map((e) => (
          <li key={e.species}>
            <button
              type="button"
              onClick={() => openDetail(canonicalSpeciesId(e.species))}
              className="flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-left transition hover:bg-[var(--bg-elev-strong)]"
            >
              <PokemonSprite
                url={e.sprite_url}
                fallbackUrl={e.sprite_fallback_url ?? undefined}
                homeUrl={e.home_sprite_url ?? undefined}
                name={e.species}
                size={28}
                variant="pixel"
              />
              <span
                className="flex-1 truncate text-xs"
                style={{ color: "var(--text)" }}
              >
                {e.species}
              </span>
              <span
                className="shrink-0 text-[11px] font-semibold tabular-nums"
                style={{ color: accentColor }}
              >
                {direction === "up" ? "▲" : "▼"}{" "}
                {t("dashboard.trending_change_pp", {
                  value: Math.abs(e.change_percentage ?? 0).toFixed(1),
                })}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
