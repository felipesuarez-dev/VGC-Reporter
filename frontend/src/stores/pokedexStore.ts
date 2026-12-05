import { create } from "zustand";

import type { PokedexSort } from "../lib/pokedexSort";

export type { PokedexSort };

interface PokedexState {
  sort: PokedexSort;
  selectedPokemonId: string | null;
  setSort: (sort: PokedexSort) => void;
  openDetail: (id: string) => void;
  closeDetail: () => void;
}

export const usePokedexStore = create<PokedexState>((set) => ({
  sort: "usage",
  selectedPokemonId: null,
  setSort: (sort) => set({ sort }),
  openDetail: (selectedPokemonId) => set({ selectedPokemonId }),
  closeDetail: () => set({ selectedPokemonId: null }),
}));
