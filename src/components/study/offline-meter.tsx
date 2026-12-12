import { useState } from "react";
import { X } from "lucide-react";
import { Sheet } from "@/components/primitives/sheet";
import { removeOffline } from "@/components/study/offline-actions";
import { PinMark } from "@/components/study/pin-button";
import { useOfflinePins } from "@/hooks/useOfflinePins";
import { pinnedBytes } from "@/lib/offlinePins";
import { baseName, formatSize, prettyName } from "@/lib/studyFiles";

/**
 * Under Study's storage: how much of the uploaded folder (`of`, the storage meter's figure) is
 * kept on this device. Pins have no cap, so a full bar is the whole folder offline. Tapped, every
 * pinned file, each with a way to remove it, or all of them.
 */
export function OfflineMeter({ of }: { of?: number }) {
  const pins = useOfflinePins();
  const [open, setOpen] = useState(false);
  const paths = Object.keys(pins).sort();
  if (!paths.length) return null;
  const used = pinnedBytes(pins);
  // The Mac measures the folder only when it syncs, so a fresh pin can run ahead of it.
  const total = Math.max(used, of ?? used);
  const label = of ? `${formatSize(used)} of ${formatSize(total)}` : formatSize(used);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" className="block w-full rounded-xl px-1 text-left">
        <span className="flex items-baseline justify-between gap-3 text-xs font-semibold text-muted">
          <span>Offline · {paths.length === 1 ? "1 file" : `${paths.length} files`}</span>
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
        description={`${label} on this device.`}
        primary={{ label: "Remove all", danger: true, onClick: () => void removeOffline(paths).then(() => setOpen(false)) }}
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
              </span>
              <span className="shrink-0 text-xs text-muted tabular">{formatSize(pins[path].size)}</span>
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
