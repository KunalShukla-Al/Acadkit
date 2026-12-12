import { useEffect, useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchStudyManifest } from "@/api/studyFiles";
import { usePin } from "@/hooks/useData";
import { currentPins, subscribePins, type Pins } from "@/lib/offlinePins";

/** This account's offline pins, live (src/lib/offlinePins.ts). */
export function useOfflinePins(): Pins {
  return useSyncExternalStore(subscribePins, currentPins);
}

const keeper = () => import("@/lib/pinKeeper");

/**
 * In the app shell, while there are pins: keep them in step with the manifest, and download what's
 * queued now and on coming back online, with what failed for want of a connection
 * (src/lib/pinKeeper.ts, loaded only then).
 */
export function usePinKeeper() {
  const pin = usePin();
  const any = Object.keys(useOfflinePins()).length > 0;
  const manifest = useQuery({ queryKey: ["study-files", pin], queryFn: () => fetchStudyManifest(pin), staleTime: 5 * 60_000, enabled: any });
  const files = manifest.data?.files;
  useEffect(() => {
    if (!files) return;
    void keeper().then((m) => m.followFiles(files).then(m.keepPins)).catch(() => {});
  }, [files]);
  useEffect(() => {
    if (!any) return;
    const go = () =>
      void keeper()
        .then((m) => {
          m.retryOffline();
          return m.keepPins();
        })
        .catch(() => {});
    go();
    window.addEventListener("online", go);
    return () => window.removeEventListener("online", go);
  }, [any]);
}
