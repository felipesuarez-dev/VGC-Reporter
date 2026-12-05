import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { OWNED_SPECIES_KEY, parseOwned, serializeOwned, toggleOwned } from "../lib/collection";
import { ipc } from "../lib/ipc";
import { queryKeys } from "../lib/queryKeys";

/** The Pokémon the user marked as owned ("Mi caja"), stored in settings. */
export function useOwnedSpecies() {
  const qc = useQueryClient();
  const owned = useQuery({
    queryKey: queryKeys.ownedSpecies,
    queryFn: async () => parseOwned((await ipc.getSettings())[OWNED_SPECIES_KEY]),
    staleTime: Infinity,
  });
  const toggle = useMutation({
    mutationFn: async (species: string) => {
      const next = toggleOwned(owned.data ?? new Set(), species);
      await ipc.setSetting(OWNED_SPECIES_KEY, serializeOwned(next));
      return next;
    },
    onSuccess: (next) => qc.setQueryData(queryKeys.ownedSpecies, next),
  });
  return { owned: owned.data ?? new Set<string>(), toggle: toggle.mutate };
}
