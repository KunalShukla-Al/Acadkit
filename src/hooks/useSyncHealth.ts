import { useMemo } from "react";
import { buildEffectiveMap, semesterWindow } from "@acadkit/core/calendar";
import { lastClassDay, syncHealth } from "@/lib/syncHealth";
import { usePortalSnapshots, useSettings } from "@/hooks/useData";

/** Whether the portal sync is keeping up, final once it read the semester's last class day. */
export function useSyncHealth() {
  const { data: snapshots } = usePortalSnapshots();
  const { data: settings } = useSettings();

  // Depend on the fields, not the settings object: React Query hands back a new one on every refetch.
  const declared = settings?.declared_holidays;
  const semStart = settings?.sem_start ?? null;
  const semEnd = settings?.sem_end ?? null;
  const lastClass = useMemo(
    () => lastClassDay(buildEffectiveMap(declared ?? [], semesterWindow({ sem_start: semStart, sem_end: semEnd }))),
    [declared, semStart, semEnd]
  );
  return useMemo(() => syncHealth(snapshots ?? [], new Date(), lastClass), [snapshots, lastClass]);
}
