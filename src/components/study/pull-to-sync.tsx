import { useEffect, useRef, useState } from "react";
import { ArrowDown, Laptop, Loader2 } from "lucide-react";
import { Line } from "@/components/primitives/line";
import { TONE, type Tone } from "@/components/primitives/tone";
import { useMacSync } from "@/hooks/useMacSync";
import type { MacState } from "@/lib/mac";
import { PHASE_LINE, PULL_ARM, pullDistance, waiting, type SyncPhase } from "@/lib/pull";
import { cn } from "@/lib/utils";

const PHASE_TONE: Record<Exclude<SyncPhase, "idle">, Tone> = {
  asked: "ink",
  syncing: "ink",
  done: "good",
  asleep: "warn",
  silent: "warn",
  failed: "bad",
};

/**
 * Pull down at the top of Study to make the Mac sync now, instead of at its
 * next 3-minute check. While pulling, the space that opens says what letting
 * go does; after, one line follows the Mac live: asking, syncing, up to
 * date, or asleep.
 */
export function PullToSync({ mac }: { mac: MacState | null }) {
  const { phase, ask } = useMacSync(mac);
  const [distance, setDistance] = useState(0);
  // The latest ask, for the touch listeners, which are attached once.
  const askRef = useRef(ask);
  useEffect(() => {
    askRef.current = ask;
  });

  useEffect(() => {
    let start: number | null = null;
    let pulled = 0;
    const onStart = (e: TouchEvent) => {
      // Only from the very top, with one finger, and not from inside a text box.
      const field = (e.target as Element | null)?.closest?.("input, textarea, [contenteditable]");
      start = window.scrollY <= 0 && e.touches.length === 1 && !field ? e.touches[0].clientY : null;
      pulled = 0;
    };
    const onMove = (e: TouchEvent) => {
      if (start === null) return;
      if (window.scrollY > 0) {
        start = null;
        pulled = 0;
        setDistance(0);
        return;
      }
      pulled = pullDistance(e.touches[0].clientY - start);
      setDistance(pulled);
    };
    const onEnd = () => {
      if (start !== null && pulled >= PULL_ARM) askRef.current();
      start = null;
      pulled = 0;
      setDistance(0);
    };
    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd);
    window.addEventListener("touchcancel", onEnd);
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
    };
  }, []);

  const armed = distance >= PULL_ARM;
  return (
    <>
      {distance > 0 && (
        <div aria-hidden style={{ height: distance }} className="-mt-2 flex items-end justify-center overflow-hidden pb-2 text-xs font-bold text-muted">
          <span className="flex items-center gap-1.5">
            <ArrowDown className={cn("h-3.5 w-3.5 transition-transform", armed && "rotate-180 text-accent")} />
            {armed ? "Let go to sync your Mac" : "Pull to sync your Mac"}
          </span>
        </div>
      )}
      {/* Said aloud as it changes, so a screen reader hears the Mac answer; out of the page's flow while empty. */}
      <div role="status" aria-live="polite" className={cn("px-1", phase === "idle" && "sr-only")}>
        {phase !== "idle" && (
          <Line icon={waiting(phase) ? Loader2 : Laptop} className={cn(waiting(phase) && "[&_svg]:motion-safe:animate-spin")}>
            <span className={TONE[PHASE_TONE[phase]]}>{PHASE_LINE[phase]}</span>
          </Line>
        )}
      </div>
    </>
  );
}
