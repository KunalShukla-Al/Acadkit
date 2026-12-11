import { useQuery } from "@tanstack/react-query";
import { Laptop, Loader2, Pin, PinOff, Share, Trash2, TriangleAlert, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { askMacToOpen, fetchStudyBlob } from "@/api/studyFiles";
import { Sheet } from "@/components/primitives/sheet";
import { removeOffline } from "@/components/study/offline-actions";
import { usePin } from "@/hooks/useData";
import { useOfflinePins } from "@/hooks/useOfflinePins";
import { PIN_BUDGET } from "@/lib/offlinePins";
import { pinFile, retryPin } from "@/lib/pinKeeper";
import { shareFile } from "@/lib/saveFile";
import { baseName, formatSize, prettyName, type StudyFile } from "@/lib/studyFiles";
import { cn } from "@/lib/utils";

function Action({ icon: Icon, label, note, onClick, disabled, danger, spin }: {
  icon: LucideIcon;
  label: string;
  note?: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  spin?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold hover:bg-surface-2 disabled:opacity-50",
        danger && "text-bad-deep"
      )}
    >
      <Icon className={cn("h-5 w-5 shrink-0", !danger && "text-muted", spin && "motion-safe:animate-spin")} aria-hidden />
      <span className="min-w-0 flex-1">
        {label}
        {note && <span className="block text-xs font-medium text-muted">{note}</span>}
      </span>
    </button>
  );
}

/**
 * A file's one menu, from holding its row or right-clicking it: keep it offline (or stop), open it
 * on the Mac, share it, and delete it with Undo.
 */
export function FileMenu({ file, open, onOpenChange, onDelete }: {
  file: StudyFile;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Delete at once, with Undo in its toast. Absent where files can't be deleted. */
  onDelete?: () => void;
}) {
  const pin = usePin();
  const kept = useOfflinePins()[file.path];
  const close = () => onOpenChange(false);
  // The bytes, fetched as the menu opens: the share sheet only opens straight from a tap.
  const bytes = useQuery({
    queryKey: ["study-file", pin, file.key],
    queryFn: () => fetchStudyBlob(file),
    enabled: open,
    staleTime: Infinity,
    gcTime: 10 * 60_000,
    retry: 1,
  });
  const blob = bytes.data instanceof Blob ? bytes.data : null;
  const folder = prettyName(file.path.split("/").slice(0, -1).join(" / "));

  const keep = () => {
    if (kept?.state === "failed") return retryPin(file.path);
    if (kept) return void removeOffline([file.path]);
    const res = pinFile(file);
    if (!res.ok) {
      toast.error("Not enough room for offline files", {
        description: `It needs ${formatSize(res.need)}; ${formatSize(res.left)} of ${formatSize(PIN_BUDGET)} is left.`,
      });
    }
  };

  const openOnMac = () => {
    close();
    askMacToOpen(pin, file.path).then(
      () => toast("Opening it on your Mac", { description: "If your Mac is asleep, it won't open until you wake it and ask again." }),
      () => toast.error("Couldn't reach your Mac", { description: "Check your connection and try again." })
    );
  };

  const keepAction =
    kept?.state === "ready"
      ? { icon: PinOff, label: "Remove from offline", note: "Kept on this device" }
      : kept?.state === "failed"
        ? { icon: TriangleAlert, label: "Try keeping offline again", note: kept.error }
        : kept
          ? { icon: Loader2, label: "Stop keeping offline", note: "Downloading to this device…", spin: true }
          : { icon: Pin, label: "Keep offline", note: `Opens with no signal · ${formatSize(file.size)}` };

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={baseName(file.path)} description={folder ? `${folder} · ${formatSize(file.size)}` : formatSize(file.size)}>
      <div className="-mx-1 space-y-0.5">
        <Action {...keepAction} onClick={keep} />
        <Action icon={Laptop} label="Open on your Mac" onClick={openOnMac} />
        <Action
          icon={blob ? Share : bytes.isError ? TriangleAlert : Loader2}
          spin={!blob && !bytes.isError}
          label="Share"
          note={blob ? undefined : bytes.isError ? "Couldn't get the file to share" : "Getting the file…"}
          disabled={!blob}
          onClick={() => {
            if (blob) shareFile(blob, baseName(file.path));
          }}
        />
        {onDelete && (
          <Action
            icon={Trash2}
            label="Delete"
            note="Your Mac moves it to the Trash"
            danger
            onClick={() => {
              close();
              onDelete();
            }}
          />
        )}
      </div>
    </Sheet>
  );
}
