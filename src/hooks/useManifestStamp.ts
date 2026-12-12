import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchManifestStamp } from "@/api/studyFiles";
import { manifestBehind, STAMP_EVERY } from "@/lib/manifestFreshness";

/** The manifest stamp each PIN was last refreshed for, shared by everything watching it. */
const seenStamp = new Map<string, string>();

/**
 * While `on`, ask every minute when the Mac last wrote the manifest, and refetch it after a sync.
 * Study's lists and the offline keeper share the one check and its refetch.
 */
export function useManifestStamp(pin: string, fetchedAt: number, on: boolean) {
  const qc = useQueryClient();
  const stamp = useQuery({
    queryKey: ["study-files-stamp", pin],
    queryFn: () => fetchManifestStamp(pin),
    enabled: on,
    refetchInterval: STAMP_EVERY,
    staleTime: STAMP_EVERY / 2,
    retry: false,
  });
  useEffect(() => {
    if (!stamp.data || !fetchedAt) return;
    if (manifestBehind(stamp.data, seenStamp.get(pin), fetchedAt)) qc.invalidateQueries({ queryKey: ["study-files", pin] });
    seenStamp.set(pin, stamp.data);
  }, [stamp.data, fetchedAt, pin, qc]);
}
