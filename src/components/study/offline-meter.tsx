import { useState } from "react";
import { RotateCw, X } from "lucide-react";
import { Sheet } from "@/components/primitives/sheet";
import { removeOffline } from "@/components/study/offline-actions";
import { PinMark } from "@/components/study/pin-button";
import { useOfflinePins } from "@/hooks/useOfflinePins";
import { offlineSummary } from "@/lib/offlinePins";
import { retryPin, retryPins } from "@/lib/pinKeeper";
import { baseName, formatSize, prettyName, sizePair, type StudyFile } from "@/lib/studyFiles";
import { useAppStore } from "@/store/app";

/**
 * Under Study's storage while files are on their way, failed or only partly kept: how many of the
 * folder's files are here, on one line. It goes once they all are; Settings' Auto-download row then
 * says so. Tapped, the list of kept files.
 */
export function OfflineMeter({ files }: { files?: StudyFile[] }) {
  const pins = useOfflinePins();
  const [open, setOpen] = useState(false);
  const s = offlineSummary(pins, files);
  const shown = s.all.length > 0 && !s.done;
  if (!shown && !open) return null;
  const sizes = sizePair(s.used, s.total);
  return (
    <>
      {/* An open list outlives the meter: the last file can arrive while it's up. */}
      {shown && (
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" className="block w-full rounded-xl px-1 text-left">
        <span className="flex items-baseline justify-between gap-3 whitespace-nowrap text-xs font-semibold text-muted">
          <span className="min-w-0 truncate">
            {s.coming ? "Downloading" : "Offline"} · {s.here.length} of {s.count}
            {s.failed.length > 0 && <span className="text-bad-deep"> · {s.failed.length} failed</span>}
          </span>
          <span className="shrink-0 tabular">{sizes}</span>
        </span>
        <span
          role="meter"
          aria-label="Offline storage used"
          aria-valuemin={0}
          aria-valuemax={s.total}
          aria-valuenow={s.used}
          aria-valuetext={sizes}
          className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-surface-2"
        >
          <span className="block h-full rounded-full bg-good" style={{ width: `${(s.used / s.total) * 100}%` }} />
        </span>
      </button>
      )}
      <OfflineSheet open={open} onOpenChange={setOpen} files={files} />
    </>
  );
}

/**
 * Every pinned file, failed ones first with why and a way to try again, each with a way to remove
 * it. Removing them all turns auto-download off, or it would bring them straight back.
 */
export function OfflineSheet({ open, onOpenChange, files }: { open: boolean; onOpenChange: (open: boolean) => void; files?: StudyFile[] }) {
  const pins = useOfflinePins();
  const setAutoDownload = useAppStore((s) => s.setAutoDownload);
  const s = offlineSummary(pins, files);
  const paths = [...s.failed, ...s.all.filter((p) => pins[p].state !== "failed")];
  const removeAll = () => {
    setAutoDownload(false);
    void removeOffline(paths).then(() => onOpenChange(false));
  };
  const kept = `${formatSize(s.used)} on this device.`;
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Kept offline"
      description={s.failed.length ? `${kept} ${s.failed.length} couldn't be kept.` : kept}
      primary={
        s.failed.length
          ? { label: s.failed.length === 1 ? "Try it again" : `Try all ${s.failed.length} again`, onClick: () => retryPins(s.failed) }
          : { label: "Remove all", danger: true, onClick: removeAll }
      }
      secondary={s.failed.length ? { label: "Remove all", onClick: removeAll } : undefined}
    >
      <ul aria-label="Offline files" className="divide-y">
        {paths.map((path) => (
          <li key={path} className="flex items-center gap-3 py-2.5 text-sm">
            <PinMark path={path} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold" title={path}>
                {baseName(path)}
              </span>
              <span className="block truncate text-xs text-muted">{prettyName(path.split("/").slice(0, -1).join(" / "))}</span>
              {pins[path].state === "failed" && <span className="block text-xs text-bad-deep">{pins[path].error}</span>}
            </span>
            <span className="shrink-0 text-xs text-muted tabular">{formatSize(s.bytes(path))}</span>
            {pins[path].state === "failed" && (
              <button
                type="button"
                onClick={() => retryPin(path)}
                aria-label={`Try ${baseName(path)} again`}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-muted hover:text-ink"
              >
                <RotateCw className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => void removeOffline([path])}
              aria-label={`Remove ${baseName(path)} from offline`}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-muted hover:text-bad-deep"
            >
              <X className="h-4 w-4" />
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
