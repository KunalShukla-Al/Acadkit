import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { useDialog } from "@/hooks/useDialog";
import { checkPin, makeLock, validPin, type PinLock } from "@/lib/trackerLock";
import { trackerStore } from "@/lib/trackerStore";

/** The PIN boxes: digits only, never filled in by the browser. */
function PinInput(props: { label: string; value: string; onChange: (pin: string) => void }) {
  return (
    <Field label={props.label}>
      <Input
        type="password"
        inputMode="numeric"
        autoComplete="off"
        maxLength={8}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value.replace(/\D/g, ""))}
      />
    </Field>
  );
}

/** Erasing is the way past a forgotten PIN: nothing else can open the entries. */
function useErase(onErased: () => void) {
  const dialog = useDialog();
  return async (title: string) => {
    const ok = await dialog.confirm({
      title,
      body: "Every entry and weight on this device is deleted, and the PIN with them. Export a CSV first if you want a copy.",
      confirmLabel: "Erase",
      destructive: true,
    });
    if (!ok) return;
    await trackerStore().erase();
    onErased();
  };
}

/** The section, locked: its PIN opens it. */
export function LockScreen({ lock, onOpen }: { lock: PinLock; onOpen: () => void }) {
  const [pin, setPin] = useState("");
  const [wrong, setWrong] = useState(false);
  const [checking, setChecking] = useState(false);
  const erase = useErase(onOpen);

  return (
    <div className="mx-auto max-w-sm space-y-4 pt-8">
      <h1 className="text-2xl font-extrabold tracking-tight">Tracker</h1>
      <form
        className="card space-y-3 p-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setChecking(true);
          const ok = await checkPin(lock, pin);
          setChecking(false);
          if (ok) return onOpen();
          setWrong(true);
          setPin("");
        }}
      >
        <PinInput
          label="PIN"
          value={pin}
          onChange={(p) => {
            setPin(p);
            setWrong(false);
          }}
        />
        {wrong && (
          <p role="alert" className="text-sm text-bad-deep">
            That PIN doesn't match.
          </p>
        )}
        <Button type="submit" variant="secondary" className="w-full" disabled={pin.length < 4 || checking}>
          Open
        </Button>
      </form>
      <Button type="button" variant="ghost" size="sm" className="w-full" onClick={() => void erase("Forgot the PIN? Erase the tracker")}>
        Forgot the PIN?
      </Button>
    </div>
  );
}

/** Where the entries live, the PIN, and erasing everything. */
export function PrivacyCard({ lock, onLockSet }: { lock: PinLock | null; onLockSet: () => void }) {
  const dialog = useDialog();
  const [editing, setEditing] = useState(false);
  const [pin, setPin] = useState("");
  const [again, setAgain] = useState("");
  const erase = useErase(() => toast("Tracker erased"));
  const mismatch = again.length >= pin.length && again !== pin;

  const close = () => {
    setEditing(false);
    setPin("");
    setAgain("");
  };

  return (
    <section aria-labelledby="privacy-title" className="card space-y-3 p-4">
      <div>
        <h2 id="privacy-title" className="text-base font-bold">
          This device only
        </h2>
        <p className="mt-0.5 text-sm text-muted">
          Entries stay on this device. They aren't synced, backed up or sent anywhere, so export a CSV to keep a copy.
        </p>
      </div>

      {editing ? (
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!validPin(pin) || pin !== again) return;
            await trackerStore().setLock(await makeLock(pin));
            onLockSet();
            close();
            toast("PIN set");
          }}
        >
          <PinInput label="New PIN, 4 to 8 digits" value={pin} onChange={setPin} />
          <PinInput label="The same PIN again" value={again} onChange={setAgain} />
          {mismatch && again.length > 0 && <p className="text-sm text-bad-deep">The two PINs differ.</p>}
          <div className="flex gap-2">
            <Button type="submit" variant="secondary" size="sm" disabled={!validPin(pin) || pin !== again}>
              Save PIN
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={close}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={() => setEditing(true)}>
            {lock ? "Change PIN" : "Lock with a PIN"}
          </Button>
          {lock && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={async () => {
                if (await dialog.confirm({ title: "Remove the PIN?", body: "The tracker will open without one.", confirmLabel: "Remove" })) {
                  await trackerStore().setLock(null);
                }
              }}
            >
              Remove PIN
            </Button>
          )}
          <Button type="button" variant="ghost" size="sm" className="text-bad-deep" onClick={() => void erase("Erase the tracker?")}>
            Erase all
          </Button>
        </div>
      )}
    </section>
  );
}
