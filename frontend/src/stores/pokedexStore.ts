import { create } from "zustand";

export type PokedexSort = "generation" | "alphabetical" | "usage";

interface PokedexState {
  sort: PokedexSort;
  /** List the active regulation's eligible Pokémon before the rest. */
  regulationFirst: boolean;
  selectedPokemonId: string | null;
  setSort: (sort: PokedexSort) => void;
  setRegulationFirst: (enabled: boolean) => void;
  openDetail: (id: string) => void;
  closeDetail: () => void;
}

export const usePokedexStore = create<PokedexState>((set) => ({
  sort: "usage",
  regulationFirst: false,
  selectedPokemonId: null,
  setSort: (sort) => set({ sort }),
  setRegulationFirst: (regulationFirst) => set({ regulationFirst }),
  openDetail: (selectedPokemonId) => set({ selectedPokemonId }),
  closeDetail: () => set({ selectedPokemonId: null }),
}));
