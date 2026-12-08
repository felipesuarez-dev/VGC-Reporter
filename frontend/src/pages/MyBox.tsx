import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Archive, BookOpen, Trophy, X } from "lucide-react";
import { ipc } from "../lib/ipc";
import { queryKeys } from "../lib/queryKeys";
import { boxEntries } from "../lib/collection";
import { useOwnedSpecies } from "../hooks/useOwnedSpecies";
import { useRegulationCatalog } from "../hooks/useRegulationCatalog";
import { usePokedexStore } from "../stores/pokedexStore";
import { PokemonSprite } from "../components/pokemon/PokemonSprite";
import { TypeBadge } from "../components/pokemon/TypeBadge";

/**
 * "Mi caja": the Pokémon the user owns. Before 0.10.0 they could be marked in
 * the Pokédex but there was nowhere to see them (Felipe: "guardo Pokémon en
 * mi caja pero no sé dónde verla").
 */
export function MyBox() {
  const { t } = useTranslation();
  const { owned, toggle } = useOwnedSpecies();
  const openDetail = usePokedexStore((s) => s.openDetail);
  const { active } = useRegulationCatalog();
  const { data: pokedex, isLoading } = useQuery({
    queryKey: queryKeys.pokedex.search("", undefined),
    queryFn: () => ipc.searchPokemon(undefined, undefined),
  });
  const allowed = useQuery({
    queryKey: queryKeys.allowedSpecies(active?.id ?? ""),
    queryFn: () => ipc.getAllowedSpecies(active?.id ?? ""),
    staleTime: Infinity,
    enabled: Boolean(active),
  });
  const entries = useMemo(
    () => boxEntries(pokedex ?? [], owned, allowed.data ?? null),
    [pokedex, owned, allowed.data],
  );
  const legalCount = entries.filter((entry) => entry.legal).length;

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <Archive size={22} style={{ color: "var(--accent)" }} />
            {t("box.title")}
          </h1>
          <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
            {entries.length > 0 && active
              ? t("box.summary", { count: entries.length, legal: legalCount, code: active.code })
              : t("box.subtitle")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/pokedex" className="btn-ghost">
            <BookOpen size={14} className="mr-1" />
            {t("box.add_from_pokedex")}
          </Link>
          <Link
            to="/top-teams?buildable=1"
            className="btn-primary"
            aria-disabled={entries.length === 0}
            onClick={(event) => entries.length === 0 && event.preventDefault()}
          >
            <Trophy size={14} className="mr-1" />
            {t("box.buildable_teams")}
          </Link>
        </div>
      </header>

      {isLoading ? (
        <div className="card text-sm" style={{ color: "var(--text-muted)" }}>
          {t("common.loading")}
        </div>
      ) : entries.length === 0 ? (
        <div className="card space-y-2 text-sm" style={{ color: "var(--text-muted)" }}>
          <p className="font-semibold" style={{ color: "var(--text)" }}>
            {t("box.empty_title")}
          </p>
          <p>{t("box.empty_body")}</p>
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5" data-testid="box-grid">
          {entries.map(({ pokemon, legal }) => (
            <li key={pokemon.id} className="card relative flex flex-col items-center gap-1 p-3 text-center">
              <button
                type="button"
                className="absolute right-1 top-1 flex h-8 w-8 items-center justify-center rounded hover:bg-[var(--bg-elev-strong)]"
                style={{ color: "var(--text-dim)" }}
                title={t("box.remove", { name: pokemon.name })}
                aria-label={t("box.remove", { name: pokemon.name })}
                onClick={() => toggle(pokemon.name)}
              >
                <X size={14} />
              </button>
              <button
                type="button"
                className="flex flex-col items-center gap-1"
                onClick={() => openDetail(pokemon.id)}
                title={t("box.open_detail")}
              >
                <PokemonSprite
                  url={pokemon.sprite_url}
                  fallbackUrl={pokemon.sprite_fallback_url}
                  homeUrl={pokemon.home_sprite_url}
                  name={pokemon.name}
                  size={64}
                />
                <span className="text-sm font-semibold" style={{ color: "var(--text)" }}>
                  {pokemon.name}
                </span>
              </button>
              <span className="flex flex-wrap justify-center gap-1">
                {pokemon.types.map((type) => (
                  <TypeBadge key={type} type={type} />
                ))}
              </span>
              {active && (
                <span
                  className="rounded px-1.5 py-0.5 text-[9px] font-semibold"
                  style={{
                    backgroundColor: legal
                      ? "color-mix(in srgb, var(--success) 14%, transparent)"
                      : "var(--bg-elev-strong)",
                    color: legal ? "var(--success)" : "var(--text-dim)",
                  }}
                >
                  {legal ? t("box.legal", { code: active.code }) : t("box.not_legal", { code: active.code })}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
