import { create } from "zustand";

/**
 * Cross-page intents for "Mi caja". The view tabs rewrite the URL and drop
 * query strings, so `?tab=box` / `?buildable=1` never reached the pages.
 */
interface CollectionState {
  /** Pokédex view: the whole Pokédex or only the box. */
  pokedexView: "all" | "box";
  /** Top Teams filtered to teams buildable from the box. */
  onlyBuildable: boolean;
  setPokedexView: (view: "all" | "box") => void;
  setOnlyBuildable: (value: boolean) => void;
}

export const useCollectionStore = create<CollectionState>((set) => ({
  pokedexView: "all",
  onlyBuildable: false,
  setPokedexView: (pokedexView) => set({ pokedexView }),
  setOnlyBuildable: (onlyBuildable) => set({ onlyBuildable }),
}));
