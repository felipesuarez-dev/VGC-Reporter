import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { OWNED_SPECIES_KEY, parseOwned, serializeOwned, toggleOwned } from "../lib/collection";
import { ipc } from "../lib/ipc";
import { queryKeys } from "../lib/queryKeys";

async function readOwned(): Promise<Set<string>> {
  return parseOwned((await ipc.getSettings())[OWNED_SPECIES_KEY]);
}

/**
 * The Pokémon the user marked as owned ("Mi caja"), stored in settings.
 *
 * Each toggle re-reads the stored box before writing. Before 0.10.0 it built
 * the new list from the in-memory copy, so a tap before the settings loaded
 * (or from a second open view) wrote an empty or partial list over the box.
 */
export function useOwnedSpecies() {
  const qc = useQueryClient();
  const owned = useQuery({
    queryKey: queryKeys.ownedSpecies,
    queryFn: readOwned,
    staleTime: Infinity,
  });
  const toggle = useMutation({
    // Same scope = run one after another, so two quick taps never race.
    scope: { id: "owned-species" },
    mutationFn: async (species: string) => {
      const next = toggleOwned(await readOwned(), species);
      await ipc.setSetting(OWNED_SPECIES_KEY, serializeOwned(next));
      return next;
    },
    onSuccess: (next) => qc.setQueryData(queryKeys.ownedSpecies, next),
  });
  return { owned: owned.data ?? new Set<string>(), toggle: toggle.mutate, loading: owned.isLoading };
}
