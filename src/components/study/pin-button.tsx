import { useEffect, useRef } from "react";
import { CircleCheck, Loader2, Pin, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { removeOffline } from "@/components/study/offline-actions";
import { useOfflinePins } from "@/hooks/useOfflinePins";
import { confirmTap } from "@/lib/haptics";
import { PIN_BUDGET, type OfflinePin } from "@/lib/offlinePins";
import { pinFile, retryPin } from "@/lib/pinKeeper";
import { formatSize, type StudyFile } from "@/lib/studyFiles";
import { cn } from "@/lib/utils";

/** What a pin's state says, read aloud and as its tip. */
function pinLabel(pin: OfflinePin | undefined): string {
  if (!pin) return "Keep offline";
  if (pin.state === "ready") return "Kept offline. Tap to remove.";
  if (pin.state === "failed") return `Couldn't keep offline: ${pin.error ?? ""} Tap to try again.`;
  return "Downloading to keep offline. Tap to stop.";
}

/** The viewer's pin: keep this file on the device, and see it go from downloading to ready, or why it failed. */
export function PinButton({ file }: { file: StudyFile }) {
  const pin = useOfflinePins()[file.path];
  const state = pin?.state;

  // Said once when a download that was under way here fails.
  const was = useRef(state);
  useEffect(() => {
    if (was.current && was.current !== "failed" && state === "failed" && pin?.error) {
      toast.error("Couldn't keep it offline", { description: pin.error, action: { label: "Try again", onClick: () => retryPin(file.path) } });
    }
    was.current = state;
  }, [state, pin?.error, file.path]);

  const onClick = () => {
    if (state === "failed") return retryPin(file.path);
    if (pin) return void removeOffline([file.path]);
    const res = pinFile(file);
    if (res.ok) return confirmTap(10);
    toast.error("Not enough room for offline files", {
      description: `It needs ${formatSize(res.need)}; ${formatSize(res.left)} of ${formatSize(PIN_BUDGET)} is left.`,
    });
  };

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={!!pin}
      aria-label={pinLabel(pin)}
      className={cn(
        "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-ink",
        state === "ready" && "text-good-deep",
        state === "failed" && "text-bad-deep"
      )}
    >
      <PinIcon pin={pin} className="h-5 w-5" />
    </button>
  );
}

function PinIcon({ pin, className }: { pin: OfflinePin | undefined; className: string }) {
  if (!pin) return <Pin className={className} />;
  if (pin.state === "ready") return <CircleCheck className={className} />;
  if (pin.state === "failed") return <TriangleAlert className={className} />;
  return <Loader2 className={cn(className, "motion-safe:animate-spin")} />;
}

/** A pinned file's mark in a list: kept, on its way, or failed. Nothing for a file that isn't pinned. */
export function PinMark({ path }: { path: string }) {
  const pin = useOfflinePins()[path];
  if (!pin) return null;
  return (
    <span
      role="img"
      aria-label={pin.state === "ready" ? "Kept offline" : pin.state === "failed" ? "Offline copy failed" : "Downloading to keep offline"}
      className={cn("shrink-0", pin.state === "ready" ? "text-good-deep" : pin.state === "failed" ? "text-bad-deep" : "text-muted")}
    >
      <PinIcon pin={pin} className="h-3.5 w-3.5" />
    </span>
  );
}
