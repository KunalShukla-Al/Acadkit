import { useState } from "react";
import { RotateCw, X } from "lucide-react";
import { Sheet } from "@/components/primitives/sheet";
import { removeOffline } from "@/components/study/offline-actions";
import { PinMark } from "@/components/study/pin-button";
import { useOfflinePins } from "@/hooks/useOfflinePins";
import { pinnedBytes } from "@/lib/offlinePins";
import { retryPin, retryPins } from "@/lib/pinKeeper";
import { baseName, formatSize, prettyName, type StudyFile } from "@/lib/studyFiles";
import { useAppStore } from "@/store/app";

/**
 * Under Study's storage: how much of the folder (`files`, the manifest's) is on this device,
 * counting only copies that have arrived, so a full bar is the whole folder offline. Tapped, every
 * pinned file, failed ones first with why and a way to try again, each with a way to remove it.
 * Removing them all turns auto-download off, or it would bring them straight back.
 */
export function OfflineMeter({ files }: { files?: StudyFile[] }) {
  const pins = useOfflinePins();
  const setAutoDownload = useAppStore((s) => s.setAutoDownload);
  const [open, setOpen] = useState(false);
  const all = Object.keys(pins).sort();
  if (!all.length) return null;
  const failed = all.filter((p) => pins[p].state === "failed");
  const coming = all.filter((p) => pins[p].state === "queued" || pins[p].state === "downloading").length;
  const paths = [...failed, ...all.filter((p) => pins[p].state !== "failed")];
  const removeAll = () => {
    setAutoDownload(false);
    void removeOffline(paths).then(() => setOpen(false));
  };
  const here = all.filter((p) => pins[p].state === "ready");
  const used = here.reduce((s, p) => s + pins[p].size, 0);
  const count = Math.max(files?.length ?? 0, all.length);
  const total = Math.max(used, files?.reduce((s, f) => s + f.size, 0) ?? pinnedBytes(pins));
  const whole = here.length === count;
  const label = whole ? formatSize(used) : `${formatSize(used)} of ${formatSize(total)}`;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" className="block w-full rounded-xl px-1 text-left">
        <span className="flex items-baseline justify-between gap-3 text-xs font-semibold text-muted">
          <span>
            Offline · {whole ? (count === 1 ? "1 file" : `all ${count} files`) : `${here.length} of ${count} files`}
            {coming > 0 && <span> · {coming} downloading</span>}
            {failed.length > 0 && <span className="text-bad-deep"> · {failed.length} failed</span>}
          </span>
          <span className="tabular">{label}</span>
        </span>
        <span
          role="meter"
          aria-label="Offline storage used"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={used}
          aria-valuetext={label}
          className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-surface-2"
        >
          <span className="block h-full rounded-full bg-good" style={{ width: `${(used / total) * 100}%` }} />
        </span>
      </button>
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title="Kept offline"
        description={failed.length ? `${label} on this device. ${failed.length} couldn't be kept.` : `${label} on this device.`}
        primary={
          failed.length
            ? { label: failed.length === 1 ? "Try it again" : `Try all ${failed.length} again`, onClick: () => retryPins(failed) }
            : { label: "Remove all", danger: true, onClick: removeAll }
        }
        secondary={failed.length ? { label: "Remove all", onClick: removeAll } : undefined}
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
              <span className="shrink-0 text-xs text-muted tabular">{formatSize(pins[path].size)}</span>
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
    </>
  );
}
