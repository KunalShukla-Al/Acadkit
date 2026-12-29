/** A sheet as it was left: its numbers, what is written on it, and the cells whose answers were shown. */
export interface Sheetwork {
  seed: number;
  typed: Record<string, string>;
  shown: string[];
}
const key = (id: string) => `acadkit:gym-hand:${id}`;

export const fresh = (): Sheetwork => ({ seed: Math.floor(Math.random() * 2 ** 32), typed: {}, shown: [] });

export function savedWork(id: string): Sheetwork {
  try {
    const had = JSON.parse(localStorage.getItem(key(id)) ?? "null") as Sheetwork | null;
    if (had && Number.isInteger(had.seed) && had.typed && Array.isArray(had.shown)) return had;
  } catch {
    // Storage off, or not ours to read: start a new one.
  }
  return fresh();
}

export function saveWork(id: string, work: Sheetwork) {
  try {
    localStorage.setItem(key(id), JSON.stringify(work));
  } catch {
    // It lasts until the page closes.
  }
}
