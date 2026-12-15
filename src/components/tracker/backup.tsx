import { useRef, useState, type ChangeEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useDialog } from "@/hooks/useDialog";
import { saveFile } from "@/lib/saveFile";
import { backupName, makeBackup, openBackup, readBackup } from "@/lib/trackerBackup";
import { unlock, type DeviceLock } from "@/lib/trackerLock";
import { trackerStore } from "@/lib/trackerStore";
import { formatDate, todayISO } from "@acadkit/core/dates";

/**
 * The encrypted backup and its restore. Making one asks Face ID or Touch ID
 * for the passkey's backup secret, and the file saves on a second tap: the
 * share sheet opens only straight from one. Restoring asks for the passkey
 * the file names, which may be a synced one from another device.
 */
export function BackupButtons({ lock, canRestore }: { lock: DeviceLock | null; canRestore: boolean }) {
  const dialog = useDialog();
  const fileInput = useRef<HTMLInputElement>(null);
  const [ready, setReady] = useState<{ blob: Blob; name: string } | null>(null);

  const backUp = async (lock: DeviceLock) => {
    const { verified, secret } = await unlock(lock, "backup");
    if (!verified) return;
    if (!secret) return void toast.error("This passkey can't seal a backup");
    const today = todayISO();
    setReady({ blob: await makeBackup(secret, lock.credentialId, trackerStore().get().data, today), name: backupName(today) });
  };

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const backup = readBackup(await file.text());
    if (!backup) return void toast.error("That isn't a tracker backup");
    const ok = await dialog.confirm({
      title: `Restore the backup from ${formatDate(backup.savedOn, { year: "numeric" })}?`,
      body: "Every entry, weight and limit here is replaced with the backup's. Face ID or Touch ID opens it, with the passkey it was made with.",
      confirmLabel: "Restore",
    });
    if (!ok) return;
    const { verified, secret } = await unlock(backup, "backup");
    if (!verified) return void toast.error("That didn't open the backup");
    try {
      if (!secret) throw new Error("No secret");
      await trackerStore().replace(await openBackup(secret, backup));
      toast.success("Restored");
    } catch {
      toast.error("This passkey doesn't open that backup");
    }
  };

  return (
    <>
      {lock?.encrypts === true &&
        (ready ? (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              saveFile(ready.blob, ready.name);
              setReady(null);
            }}
          >
            Save backup
          </Button>
        ) : (
          <Button type="button" variant="secondary" size="sm" onClick={() => void backUp(lock)}>
            Back up
          </Button>
        ))}
      {canRestore && (
        <>
          <input ref={fileInput} type="file" accept="application/json,.json" className="hidden" aria-label="Backup to restore" onChange={onFile} />
          <Button type="button" variant="ghost" size="sm" onClick={() => fileInput.current?.click()}>
            Restore
          </Button>
        </>
      )}
    </>
  );
}
