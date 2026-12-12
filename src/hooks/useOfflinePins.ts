import { useEffect, useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchStudyManifest } from "@/api/studyFiles";
import { usePin } from "@/hooks/useData";
import { useManifestStamp } from "@/hooks/useManifestStamp";
import { clearSeen, currentPins, subscribePins, type Pins } from "@/lib/offlinePins";
import { useAppStore } from "@/store/app";

/** This account's offline pins, live (src/lib/offlinePins.ts). */
export function useOfflinePins(): Pins {
  return useSyncExternalStore(subscribePins, currentPins);
}

const keeper = () => import("@/lib/pinKeeper");

/**
 * In the app shell, while there are pins: keep them in step with the manifest, and download what's
 * queued now and on coming back online, with what failed for want of a connection
 * (src/lib/pinKeeper.ts, loaded only then). With auto-download on, it also watches for the Mac's
 * syncs anywhere in the app, and pins what each one adds.
 */
export function usePinKeeper() {
  const pin = usePin();
  const any = Object.keys(useOfflinePins()).length > 0;
  const auto = useAppStore((s) => s.autoDownload);
  const manifest = useQuery({ queryKey: ["study-files", pin], queryFn: () => fetchStudyManifest(pin), staleTime: 5 * 60_000, enabled: any || auto });
  useManifestStamp(pin, manifest.dataUpdatedAt, auto && manifest.isSuccess);
  const files = manifest.data?.files;
  useEffect(() => {
    if (!auto) clearSeen();
    if (!files) return;
    void keeper()
      .then((m) =>
        m.followFiles(files).then(() => {
          if (auto) m.autoKeep(files);
          return m.keepPins();
        }),
      )
      .catch(() => {});
  }, [files, auto]);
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
