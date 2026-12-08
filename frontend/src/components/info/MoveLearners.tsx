import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ipc } from "../../lib/ipc";
import { queryKeys } from "../../lib/queryKeys";
import { moveLearners } from "../../lib/moveLearners";
import { useLearnsetsIndex } from "../../hooks/useLearnsetsIndex";
import { useRegulationCatalog } from "../../hooks/useRegulationCatalog";
import { usePokedexStore } from "../../stores/pokedexStore";
import { PokemonSprite } from "../pokemon/PokemonSprite";
import { ToggleSwitch } from "../ui/FormControls";

/** "Pokémon que lo aprenden" in the move detail, from the learnsets index. */
export function MoveLearners({ move, onOpen }: { move: string; onOpen?: () => void }) {
  const { t } = useTranslation();
  const { data: index, isLoading } = useLearnsetsIndex();
  const { active } = useRegulationCatalog();
  const openDetail = usePokedexStore((s) => s.openDetail);
  const [onlyLegal, setOnlyLegal] = useState(true);
  const { data: pokedex } = useQuery({
    queryKey: queryKeys.pokedex.search("", undefined),
    queryFn: () => ipc.searchPokemon(undefined, undefined),
  });
  const allowed = useQuery({
    queryKey: queryKeys.allowedSpecies(active?.id ?? ""),
    queryFn: () => ipc.getAllowedSpecies(active?.id ?? ""),
    staleTime: Infinity,
    enabled: Boolean(active),
  });
  const learners = useMemo(
    () => moveLearners(move, index ?? null, pokedex ?? [], onlyLegal ? (allowed.data ?? null) : null),
    [move, index, pokedex, onlyLegal, allowed.data],
  );

  return (
    <section className="mt-4 space-y-2" data-testid="move-learners">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>
          {t("move_detail.learners", { count: learners.length })}
        </h3>
      </div>
      {active && (
        <ToggleSwitch
          checked={onlyLegal}
          onChange={setOnlyLegal}
          label={t("move_detail.only_legal", { code: active.code })}
        />
      )}
      {isLoading ? (
        <p className="text-xs" style={{ color: "var(--text-dim)" }}>{t("common.loading")}</p>
      ) : learners.length === 0 ? (
        <p className="text-xs" style={{ color: "var(--text-dim)" }}>{t("move_detail.no_learners")}</p>
      ) : (
        <ul className="grid max-h-56 grid-cols-3 gap-1 overflow-y-auto pr-1 sm:grid-cols-4">
          {learners.map((pokemon) => (
            <li key={pokemon.id}>
              <button
                type="button"
                className="flex w-full flex-col items-center rounded-lg p-1 text-[10px] hover:bg-[var(--bg-elev-strong)]"
                style={{ color: "var(--text-muted)" }}
                title={t("move_detail.open_pokemon", { name: pokemon.name })}
                onClick={() => {
                  onOpen?.();
                  openDetail(pokemon.id);
                }}
              >
                <PokemonSprite
                  url={pokemon.sprite_url}
                  fallbackUrl={pokemon.sprite_fallback_url}
                  homeUrl={pokemon.home_sprite_url}
                  name={pokemon.name}
                  size={40}
                />
                <span className="w-full truncate">{pokemon.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
