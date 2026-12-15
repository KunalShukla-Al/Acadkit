import { useEffect, useEffectEvent, useState } from "react";
import { toast } from "sonner";
import { BackupButtons } from "@/components/tracker/backup";
import { Button } from "@/components/ui/button";
import { useDialog } from "@/hooks/useDialog";
import { canLock, makeLock, setUnlocked, unlock, unlockOnce, type DeviceLock, type Unlocked } from "@/lib/trackerLock";
import { trackerStore } from "@/lib/trackerStore";

/** Erasing is the way past a lock that won't open: nothing else can reach the entries. */
function useErase(onErased: () => void) {
  const dialog = useDialog();
  return async (title: string) => {
    const ok = await dialog.confirm({
      title,
      body: "Every entry and weight on this device is deleted, and the lock with them. Export a CSV first if you want a copy.",
      confirmLabel: "Erase",
      destructive: true,
    });
    if (!ok) return;
    await trackerStore().erase();
    onErased();
  };
}

const open = () => setUnlocked(true);

/**
 * After Face ID or Touch ID: the passkey's secret opens the sealed entries, or seals open ones.
 * A passkey that gives no secret leaves them open, and the lock says so from then on.
 */
async function letIn(lock: DeviceLock, result: Unlocked): Promise<"open" | "refused" | "unopenable"> {
  if (!result.verified) return "refused";
  const store = trackerStore();
  if (result.secret) {
    try {
      await store.open(result.secret);
    } catch {
      return "unopenable";
    }
  } else if (store.get().sealed) return "unopenable";
  else if (lock.encrypts !== false) await store.setLock({ ...lock, encrypts: false });
  open();
  return "open";
}

/**
 * Tracker or Money, locked: Face ID or Touch ID opens it. The device asks as
 * soon as the screen shows (or already has, from the tap that opened it). If
 * it can't ask without a tap, or the ask is dismissed, Unlock asks again.
 */
export function LockScreen({ lock, title }: { lock: DeviceLock; title: string }) {
  const [failed, setFailed] = useState<"refused" | "unopenable" | null>(null);
  const [checking, setChecking] = useState(true);
  const erase = useErase(open);
  const showUnopenable = useEffectEvent(() => setFailed("unopenable"));

  useEffect(() => {
    let live = true;
    void unlockOnce(lock)
      .then((result) => letIn(lock, result))
      .then((outcome) => {
        if (!live) return;
        setChecking(false);
        if (outcome === "unopenable") showUnopenable();
      });
    return () => {
      live = false;
    };
  }, [lock]);

  return (
    <div className="mx-auto max-w-sm space-y-4 pt-8">
      <h1 className="text-2xl font-extrabold tracking-tight">{title}</h1>
      <div className="card space-y-3 p-4">
        <p className="text-sm text-muted">Locked. Use Face ID or Touch ID to open it.</p>
        {failed && (
          <p role="alert" className="text-sm text-bad-deep">
            {failed === "refused" ? "That didn't unlock it. Try again." : "Face ID worked, but this passkey doesn't open the tracker's entries."}
          </p>
        )}
        <Button
          type="button"
          variant="secondary"
          className="w-full"
          disabled={checking}
          onClick={async () => {
            setChecking(true);
            const outcome = await letIn(lock, await unlockOnce(lock));
            setChecking(false);
            if (outcome !== "open") setFailed(outcome);
          }}
        >
          Unlock
        </Button>
      </div>
      <Button type="button" variant="ghost" size="sm" className="w-full" onClick={() => void erase("Can't unlock? Erase the tracker")}>
        Can't unlock?
      </Button>
    </div>
  );
}

/** Where the entries live, the lock, and erasing everything. */
export function PrivacyCard({ lock }: { lock: DeviceLock | null }) {
  const dialog = useDialog();
  const [lockable, setLockable] = useState<boolean | null>(null);
  const erase = useErase(() => toast("Tracker erased"));

  useEffect(() => {
    let live = true;
    void canLock().then((can) => live && setLockable(can));
    return () => {
      live = false;
    };
  }, []);

  return (
    <section aria-labelledby="privacy-title" className="card space-y-3 p-4">
      <div>
        <h2 id="privacy-title" className="text-base font-bold">
          This device only
        </h2>
        <p className="mt-0.5 text-sm text-muted">
          Entries stay on this device. They aren't synced or sent anywhere.
          {lock?.encrypts === true && " They're encrypted, and only your Face ID or Touch ID passkey opens them or a backup of them."}
          {lock?.encrypts === false && " This passkey can't encrypt them here, so the lock closes the screen and the entries stay readable on the device. Export a CSV to keep a copy."}
          {!lock && " Export a CSV to keep a copy, or turn on the lock to encrypt them and make backups only it opens."}
        </p>
        {lockable === false && !lock && <p className="mt-1 text-sm text-muted">This device has no Face ID or Touch ID to lock it with.</p>}
      </div>

      <div className="flex flex-wrap gap-2">
        {lock ? (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={async () => {
              if (await dialog.confirm({ title: "Turn off the lock?", body: "Tracker and Money will open without Face ID or Touch ID.", confirmLabel: "Turn off" })) {
                await trackerStore().setLock(null);
              }
            }}
          >
            Turn off the lock
          </Button>
        ) : (
          lockable && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={async () => {
                const made = await makeLock();
                if (!made) return void toast("The lock wasn't set");
                // Kept open first, so turning the lock on doesn't lock you out of the page you're on.
                open();
                await trackerStore().setLock(made.lock);
                // The secret seals the entries; a device that didn't give it with the passkey is asked once more.
                await letIn(made.lock, made.secret ? { verified: true, secret: made.secret } : await unlock(made.lock));
                const sealed = trackerStore().get().lock?.encrypts === true;
                toast(sealed ? "Tracker and Money lock with Face ID or Touch ID, and the entries are encrypted" : "Tracker and Money lock with Face ID or Touch ID");
              }}
            >
              Lock with Face ID or Touch ID
            </Button>
          )
        )}
        <BackupButtons lock={lock} canRestore={!!lock || !!lockable} />
        <Button type="button" variant="ghost" size="sm" className="text-bad-deep" onClick={() => void erase("Erase the tracker?")}>
          Erase all
        </Button>
      </div>
    </section>
  );
}
