import { useState } from "react";
import { CircleCheck, Loader2, Pin, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Line } from "@/components/primitives/line";
import { Sheet } from "@/components/primitives/sheet";
import { removeOffline } from "@/components/study/offline-actions";
import { PinMark } from "@/components/study/pin-button";
import { useOfflinePins } from "@/hooks/useOfflinePins";
import { confirmTap } from "@/lib/haptics";
import { batchStatus, PIN_BUDGET, type BatchStatus } from "@/lib/offlinePins";
import { pinFiles, retryPins } from "@/lib/pinKeeper";
import { baseName, formatSize, type StudyFile } from "@/lib/studyFiles";

/** The course's line, by how its files stand. Never "all kept" while one has failed or is missing. */
function courseLine(s: BatchStatus): { text: string; value?: string; tone: "ink" | "good" | "bad" } {
  if (s.state === "none") return { text: "Keep this course's files offline", value: formatSize(s.rest), tone: "ink" };
  if (s.state === "keeping") return { text: `Keeping offline: ${s.ready} of ${s.total} ready`, tone: "ink" };
  if (s.state === "ready") return { text: `All ${s.total} files kept offline`, tone: "good" };
  if (s.state === "failed") return { text: `${s.ready} of ${s.total} kept offline`, value: `${s.failed.length} failed`, tone: "bad" };
  return { text: `${s.ready} of ${s.total} kept offline`, value: `keep the rest · ${formatSize(s.rest)}`, tone: "ink" };
}

const ICON = { none: Pin, keeping: Loader2, ready: CircleCheck, failed: TriangleAlert, some: Pin } as const;

/**
 * Keep a whole course offline from its page: every file at once, or none if they don't fit.
 * Pinned, the line counts what's ready, and opens each file's result, failures with why.
 */
export function CoursePin({ files }: { files: StudyFile[] }) {
  const pins = useOfflinePins();
  const [open, setOpen] = useState(false);
  const status = batchStatus(pins, files);
  const line = courseLine(status);
  const Icon = ICON[status.state];

  const pinAll = () => {
    const res = pinFiles(files);
    if (res.ok) return confirmTap(10);
    toast.error("Not enough room for offline files", {
      description: `This course needs ${formatSize(res.need)}; ${formatSize(res.left)} of ${formatSize(PIN_BUDGET)} is left.`,
    });
  };

  return (
    <>
      <button
        type="button"
        onClick={() => (status.state === "none" ? pinAll() : setOpen(true))}
        aria-haspopup={status.state === "none" ? undefined : "dialog"}
        className="block w-full rounded-xl px-1 text-left hover:bg-surface-2/60"
      >
        <Line icon={Icon} value={line.value} tone={line.tone} className={status.state === "keeping" ? "[&_svg]:motion-safe:animate-spin" : undefined}>
          {line.text}
        </Line>
      </button>
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title="Offline files"
        description={`${status.ready} of ${status.total} on this device.`}
        secondary={{
          label: "Remove from offline",
          onClick: () => void removeOffline(files.map((f) => f.path).filter((p) => pins[p])).then(() => setOpen(false)),
        }}
        primary={
          status.failed.length
            ? { label: `Try ${status.failed.length === 1 ? "it" : `all ${status.failed.length}`} again`, onClick: () => retryPins(status.failed) }
            : status.state === "some"
              ? { label: `Keep the rest · ${formatSize(status.rest)}`, onClick: pinAll }
              : undefined
        }
      >
        <ul aria-label="Each file" className="divide-y">
          {files.map((f) => {
            const pin = pins[f.path];
            return (
              <li key={f.path} className="flex items-baseline gap-3 py-3 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold" title={f.path}>
                    {baseName(f.path)}
                  </span>
                  {pin?.state === "failed" && <span className="block text-xs text-bad-deep">{pin.error}</span>}
                  {!pin && <span className="block text-xs text-muted">Not kept</span>}
                </span>
                <PinMark path={f.path} />
                <span className="shrink-0 text-xs text-muted tabular">{formatSize(pin?.size ?? f.size)}</span>
              </li>
            );
          })}
        </ul>
      </Sheet>
    </>
  );
}
