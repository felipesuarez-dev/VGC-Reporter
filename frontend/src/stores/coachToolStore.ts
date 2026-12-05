import { create } from "zustand";

export interface ToolStep {
  id: string;
  name: string;
  detail?: string;
  status: "running" | "done" | "error";
}

interface CoachToolState {
  steps: ToolStep[];
  upsert: (step: ToolStep) => void;
  setStatus: (id: string, status: ToolStep["status"]) => void;
  clear: () => void;
}

/**
 * Progress of the tools the Coach delegated to the webview. Lives outside the
 * Coach page because the bridge that runs them is app-wide: the answer keeps
 * going while the user browses other views.
 */
export const useCoachToolStore = create<CoachToolState>((set) => ({
  steps: [],
  upsert: (step) =>
    set((state) => ({
      steps: [...state.steps.filter((entry) => entry.id !== step.id), step],
    })),
  setStatus: (id, status) =>
    set((state) => ({
      steps: state.steps.map((entry) => (entry.id === id ? { ...entry, status } : entry)),
    })),
  clear: () => set({ steps: [] }),
}));
