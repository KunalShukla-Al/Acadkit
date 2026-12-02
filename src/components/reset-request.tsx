import { useState } from "react";
import { toast } from "sonner";
import { Loader2, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { requestPasswordReset } from "@/lib/auth";

/**
 * Ask for a password-reset link. What it says afterwards is the same whether
 * or not the address has an account, so it can't be used to find out.
 */
export function ResetRequest({ initialEmail = "" }: { initialEmail?: string }) {
  const [email, setEmail] = useState(initialEmail);
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!email.includes("@")) {
      toast.error("Enter your email address");
      return;
    }
    setBusy(true);
    try {
      await requestPasswordReset(email);
      setSentTo(email.trim().toLowerCase());
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (sentTo)
    return (
      <div role="status" className="space-y-3 rounded-2xl border bg-surface-2/60 p-4 text-sm">
        <p className="font-semibold">Check your email</p>
        <p className="text-muted">
          If an account uses <span className="font-semibold text-ink">{sentTo}</span>, a reset link is on its way. It
          works once, for an hour.
        </p>
        <p className="text-muted">
          On an iPhone the link opens in Safari. Set the new password there, then sign in with it in the app on your
          home screen.
        </p>
        <button
          type="button"
          className="text-xs font-semibold text-muted underline-offset-4 hover:text-ink hover:underline"
          onClick={() => setSentTo(null)}
        >
          Nothing arrived? Send it again
        </button>
      </div>
    );

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Email">
        <Input
          type="email"
          inputMode="email"
          autoComplete="email"
          autoFocus
          placeholder="you@srmist.edu.in"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </Field>
      <Button size="lg" className="h-12 w-full" disabled={busy || !email}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
        {busy ? "One moment…" : "Send reset link"}
      </Button>
    </form>
  );
}
