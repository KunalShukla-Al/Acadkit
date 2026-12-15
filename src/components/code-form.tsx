import { useState } from "react";
import { toast } from "sonner";
import { ArrowRight, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { cleanCode, verifyCode } from "@/lib/secondFactor";

/** Six digits from the authenticator app, checked against the account's authenticator. */
export function CodeForm({ factorId, action, onDone }: { factorId: string; action: string; onDone?: () => void }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await verifyCode(factorId, code);
      onDone?.();
    } catch (err) {
      toast.error((err as Error).message);
      setCode("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Code">
        <Input
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          placeholder="123456"
          maxLength={7}
          value={code}
          onChange={(e) => setCode(cleanCode(e.target.value))}
          className="tabular text-lg tracking-[0.3em]"
        />
      </Field>
      <Button size="lg" className="h-12 w-full" disabled={busy || code.length !== 6}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
        {busy ? "Checking…" : action}
      </Button>
    </form>
  );
}
