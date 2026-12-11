import type { MacState } from "@/lib/mac";

/**
 * Pull down on Study to make the Mac sync now: how far the indicator follows
 * the finger, and where a request stands as the Mac's presence moves
 * (scripts/mac/link.mjs: "awake", "syncing" while a tick runs, gone asleep).
 */

/** Past this the release asks the Mac. */
export const PULL_ARM = 64;
const PULL_MAX = 96;

/** Half the finger's travel, so the pull feels held back, up to a stop. */
export function pullDistance(dy: number): number {
  return dy <= 0 ? 0 : Math.min(PULL_MAX, dy / 2);
}

export type SyncPhase = "idle" | "asked" | "syncing" | "done" | "asleep" | "failed" | "silent";

/** A request's next step as the Mac's presence changes: asked → syncing → done, or asleep. */
export function nextPhase(phase: SyncPhase, mac: MacState | null): SyncPhase {
  if (phase !== "asked" && phase !== "syncing") return phase;
  if (mac === "asleep") return "asleep";
  if (phase === "asked" && mac === "syncing") return "syncing";
  if (phase === "syncing" && mac === "awake") return "done";
  return phase;
}

/**
 * Where a request starts: an asleep Mac can't hear it, so the phone says so at once. A Mac already
 * mid-tick runs one more after it, so the request waits for that one to start.
 */
export const firstPhase = (mac: MacState | null): SyncPhase => (mac === "asleep" ? "asleep" : "asked");

/** Whether the phase is still waiting on the Mac. */
export const waiting = (phase: SyncPhase) => phase === "asked" || phase === "syncing";

/** The line the indicator shows for a phase. */
export const PHASE_LINE: Record<Exclude<SyncPhase, "idle">, string> = {
  asked: "Asking your Mac to sync…",
  syncing: "Your Mac is syncing…",
  done: "Your Mac is up to date",
  asleep: "Your Mac is asleep. It syncs when it wakes.",
  failed: "Couldn't ask your Mac to sync",
  silent: "Your Mac hasn't answered. It checks in every 3 minutes.",
};
