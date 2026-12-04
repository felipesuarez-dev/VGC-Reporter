import { create } from "zustand";
import type { Team } from "../lib/types";

export interface CoachHandoff {
  prompt: string;
  team: Team;
  rival: Team | null;
  createdAt: number;
}

interface CoachHandoffState {
  handoff: CoachHandoff | null;
  setHandoff: (handoff: CoachHandoff) => void;
  consume: () => CoachHandoff | null;
}

export const useCoachHandoffStore = create<CoachHandoffState>((set, get) => ({
  handoff: null,
  setHandoff: (handoff) => set({ handoff }),
  consume: () => {
    const current = get().handoff;
    if (current) set({ handoff: null });
    return current;
  },
}));
