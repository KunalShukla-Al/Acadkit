import { create } from "zustand";

/**
 * What I've written and solved, on this device only. Each problem's code has a key of its own, so typing rewrites
 * one short string.
 */
const PROGRESS = "acadkit:gym";
const codeKey = (id: string) => `acadkit:gym-code:${id}`;

interface Progress {
  solved?: boolean;
  /** How many hints are showing. */
  hints?: number;
  /** The worked answer has been opened. */
  answer?: boolean;
}

function read(): Record<string, Progress> {
  try {
    return JSON.parse(localStorage.getItem(PROGRESS) ?? "{}") as Record<string, Progress>;
  } catch {
    return {};
  }
}

interface GymState {
  progress: Record<string, Progress>;
  set: (id: string, change: Progress) => void;
}
export const useGym = create<GymState>((set, get) => ({
  progress: read(),
  set: (id, change) => {
    const progress = { ...get().progress, [id]: { ...get().progress[id], ...change } };
    set({ progress });
    try {
      localStorage.setItem(PROGRESS, JSON.stringify(progress));
    } catch {
      // Storage off or full: it lasts until the page closes.
    }
  },
}));

export function savedCode(id: string): string | null {
  try {
    return localStorage.getItem(codeKey(id));
  } catch {
    return null;
  }
}

export function saveCode(id: string, code: string | null) {
  try {
    if (code === null) localStorage.removeItem(codeKey(id));
    else localStorage.setItem(codeKey(id), code);
  } catch {
    // As above.
  }
}
