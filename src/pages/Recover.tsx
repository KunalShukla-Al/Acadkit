import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { toast } from "sonner";
import { ArrowRight, KeyRound, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { ResetRequest } from "@/components/reset-request";
import { CodeForm } from "@/components/code-form";
import { completeRecovery, MIN_PASSWORD, setNewPassword } from "@/lib/auth";
import { RECOVER_PATH, type RecoveryReturn } from "@/lib/recovery";

type Stage = "checking" | { code: string } | "choose" | "done" | { failed: "expired" | "invalid" | string };

/** One attempt per page load: a reset link works once, and StrictMode runs effects twice. */
let attempt: Promise<string | null> | null = null;

/** Where a password-reset link lands: open its session, then choose a new password. */
export default function Recover({ link }: { link: RecoveryReturn }) {
  const [stage, setStage] = useState<Stage>(link.kind === "failed" ? { failed: link.reason } : "checking");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // The tokens shouldn't outlive this moment in the address bar, history or a screenshot.
    window.history.replaceState(null, "", RECOVER_PATH);
    if (link.kind === "failed") return;
    attempt ??= completeRecovery(link);
    attempt.then(
      (factorId) => setStage(factorId ? { code: factorId } : "choose"),
      (err: Error) => setStage({ failed: err.message })
    );
  }, [link]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < MIN_PASSWORD) {
      toast.error(`Password needs at least ${MIN_PASSWORD} characters`);
      return;
    }
    if (password !== again) {
      toast.error("The two passwords don't match");
      return;
    }
    setBusy(true);
    try {
      await setNewPassword(password);
      setStage("done");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center px-5 pb-safe-b pt-safe-t">
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-sm">
        <div className="mb-8 flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand text-brand-ink">
            <KeyRound className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xl font-extrabold tracking-tight">AcadKit</p>
            <p className="text-xs text-muted">Reset your password</p>
          </div>
        </div>

        {stage === "checking" && (
          <p role="status" className="flex items-center gap-2 text-sm text-muted">
            <Loader2 className="h-4 w-4 animate-spin" /> Checking the link…
          </p>
        )}

        {typeof stage === "object" && "code" in stage && (
          <>
            <h1 className="mb-1 text-lg font-bold">Enter your code</h1>
            <p className="mb-4 text-sm text-muted">Two-step sign-in is on: the six digits your authenticator app shows, then a new password.</p>
            <CodeForm factorId={stage.code} action="Continue" onDone={() => setStage("choose")} />
          </>
        )}

        {stage === "choose" && (
          <>
            <h1 className="mb-4 text-lg font-bold">Choose a new password</h1>
            <form onSubmit={save} className="space-y-4">
              <Field label="New password">
                <Input
                  type="password"
                  autoComplete="new-password"
                  autoFocus
                  placeholder={`At least ${MIN_PASSWORD} characters`}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </Field>
              <Field label="Type it again">
                <Input type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
              </Field>
              <Button size="lg" className="h-12 w-full" disabled={busy || !password || !again}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
                {busy ? "One moment…" : "Save new password"}
              </Button>
            </form>
          </>
        )}

        {stage === "done" && (
          <div role="status" className="space-y-4">
            <h1 className="text-lg font-bold">Password changed</h1>
            <p className="text-sm text-muted">
              You're signed in here. If you use AcadKit from your home screen, sign in there with the new password.
            </p>
            <Button size="lg" className="h-12 w-full" onClick={() => window.location.replace("/")}>
              <ArrowRight className="h-4 w-4" /> Continue to AcadKit
            </Button>
          </div>
        )}

        {typeof stage === "object" && "failed" in stage && (
          <div className="space-y-4">
            <h1 className="text-lg font-bold">This link didn't work</h1>
            <p className="text-sm text-muted">
              {stage.failed === "expired"
                ? "Reset links work once and expire after an hour. Send yourself a new one."
                : stage.failed === "invalid"
                  ? "The link is incomplete, perhaps cut short when it was copied. Send yourself a new one."
                  : `${stage.failed} Send yourself a new one.`}
            </p>
            <ResetRequest />
            <button
              type="button"
              onClick={() => window.location.replace("/")}
              className="w-full text-center text-xs font-semibold text-muted underline-offset-4 hover:text-ink hover:underline"
            >
              Back to sign in
            </button>
          </div>
        )}
      </motion.div>
    </div>
  );
}
