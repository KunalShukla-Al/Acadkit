import type { PortalCheckMode, PortalSnapshot } from "@acadkit/core/types";

/**
 * The portal counts attendance builds on (src/hooks/useData.ts). With the check on, none:
 * every number is my own marks, and the portal's sits beside them on the card. One empty
 * array, so a memo that depends on it holds. Its own module, so the portal cards' text stays
 * out of the start bundle.
 */
const NONE: PortalSnapshot[] = [];

export function baselines(mode: PortalCheckMode | undefined, snapshots: PortalSnapshot[]): PortalSnapshot[] {
  return mode === "on" ? NONE : snapshots;
}
