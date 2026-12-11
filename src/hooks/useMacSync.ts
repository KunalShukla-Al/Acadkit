import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { askMacToSync } from "@/api/studyFiles";
import { usePin } from "@/hooks/useData";
import type { MacState } from "@/lib/mac";
import { firstPhase, nextPhase, waiting, type SyncPhase } from "@/lib/pull";

/** How long a request waits for the Mac to start before the phone says it hasn't answered. */
const ANSWER_MS = 20_000;
/** How long a finished request's line stays up. */
const SHOW_MS = 6_000;

/**
 * Ask the Mac to sync now, and follow it live through its presence (`mac`, from the page's one
 * useMacStatus): asked, syncing, up to date, or asleep. Once it's done, Study's files and the
 * Mac's jobs are fetched again.
 */
export function useMacSync(mac: MacState | null) {
  const pin = usePin();
  const qc = useQueryClient();
  const [phase, setPhase] = useState<SyncPhase>("idle");

  // Each presence change moves the request on, while rendering: no effect, no extra render.
  const [seen, setSeen] = useState(mac);
  if (mac !== seen) {
    setSeen(mac);
    setPhase(nextPhase(phase, mac));
  }

  useEffect(() => {
    if (phase !== "done") return;
    void qc.invalidateQueries({ queryKey: ["study-files", pin] });
    void qc.invalidateQueries({ queryKey: ["mac-jobs", pin] });
  }, [phase, pin, qc]);

  // An unanswered request gives up after a while, unless a tick is still running (the request
  // runs after it); a finished request's line clears.
  const wait = phase === "asked" ? (mac === "syncing" ? null : ANSWER_MS) : phase === "idle" || waiting(phase) ? null : SHOW_MS;
  useEffect(() => {
    if (wait === null) return;
    const t = window.setTimeout(() => setPhase(phase === "asked" ? "silent" : "idle"), wait);
    return () => window.clearTimeout(t);
  }, [phase, wait]);

  const ask = () => {
    if (waiting(phase)) return;
    setPhase(firstPhase(mac));
    askMacToSync(pin).catch(() => setPhase("failed"));
  };

  return { phase, ask };
}
