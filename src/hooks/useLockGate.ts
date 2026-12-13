import { useEffect } from "react";
import { isBehindLock } from "@/lib/screens";
import { setUnlocked, shouldRelock, useUnlocked, type DeviceLock } from "@/lib/trackerLock";
import { useTracker } from "@/lib/trackerStore";

/**
 * Whether Tracker or Money shows locked. With the lock on, either opens with Face ID or Touch ID,
 * and one unlock opens both. Leaving them for any other page, or 30 s in the background, locks
 * them again.
 */
export function useLockGate(): { ready: boolean; lock: DeviceLock | null; locked: boolean } {
  const { ready, lock } = useTracker();
  const unlocked = useUnlocked();

  useEffect(() => {
    let hiddenAt: number | null = null;
    const onChange = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      if (shouldRelock(hiddenAt, Date.now())) setUnlocked(false);
      hiddenAt = null;
    };
    document.addEventListener("visibilitychange", onChange);
    return () => {
      document.removeEventListener("visibilitychange", onChange);
      // The router has already moved, so this is where the page went.
      if (!isBehindLock(window.location.pathname)) setUnlocked(false);
    };
  }, []);

  return { ready, lock, locked: lock !== null && !unlocked };
}
