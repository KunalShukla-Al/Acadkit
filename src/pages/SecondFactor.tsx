import { motion } from "motion/react";
import { ShieldCheck } from "lucide-react";
import { CodeForm } from "@/components/code-form";
import { useSession } from "@/hooks/useSession";
import { signOut } from "@/lib/auth";
import { authenticator } from "@/lib/secondFactor";

/** After the password, for an account with two-step sign-in: the authenticator's code. */
export default function SecondFactor() {
  const { session } = useSession();
  const factor = authenticator(session);

  return (
    <div className="flex min-h-dvh items-center justify-center px-5 pb-safe-b pt-safe-t">
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-sm">
        <div className="mb-8 flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand text-brand-ink">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xl font-extrabold tracking-tight">AcadKit</p>
            <p className="text-xs text-muted">Two-step sign-in</p>
          </div>
        </div>

        <h1 className="mb-1 text-lg font-bold">Enter your code</h1>
        <p className="mb-4 text-sm text-muted">The six digits your authenticator app shows for AcadKit.</p>
        {factor && <CodeForm factorId={factor.id} action="Continue" />}

        <p className="mt-6 px-1 text-xs text-muted">
          Lost the app? On your Mac, <code className="font-mono">npm run mfa:reset</code> turns two-step sign-in off, and you can set it up again.
        </p>
        <button
          type="button"
          onClick={() => void signOut()}
          className="mt-4 w-full text-center text-xs font-semibold text-muted underline-offset-4 hover:text-ink hover:underline"
        >
          Sign out
        </button>
      </motion.div>
    </div>
  );
}
