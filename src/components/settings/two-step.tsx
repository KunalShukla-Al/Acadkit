import { useState } from "react";
import { toast } from "sonner";
import { Copy, Loader2, ShieldCheck, ShieldOff, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CodeForm } from "@/components/code-form";
import { useDialog } from "@/hooks/useDialog";
import { useSession } from "@/hooks/useSession";
import { authenticator, removeAuthenticator, startEnrolment, type Enrolment } from "@/lib/secondFactor";

/** The key in groups of four, the way authenticator apps ask for it. */
function grouped(secret: string): string {
  return secret.replace(/(.{4})(?=.)/g, "$1 ");
}

/** Turn two-step sign-in on (scan or type the key, then confirm one code) or off. */
export function TwoStep() {
  const { session } = useSession();
  const factor = authenticator(session);
  const { confirm } = useDialog();
  const [enrolment, setEnrolment] = useState<Enrolment | null>(null);
  const [busy, setBusy] = useState(false);

  async function begin() {
    setBusy(true);
    try {
      setEnrolment(await startEnrolment());
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function turnOff(factorId: string) {
    const ok = await confirm({
      title: "Turn off two-step sign-in?",
      body: "Your password alone will open AcadKit again, on every device.",
      confirmLabel: "Turn off",
      destructive: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await removeAuthenticator(factorId);
      toast.success("Two-step sign-in is off");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (factor) {
    return (
      <div className="space-y-3 px-4 pb-4">
        <p className="px-1 text-xs text-muted">
          Each new device asks for a code from your authenticator app after the password. Without one, the server hands over nothing.
        </p>
        <Button variant="secondary" className="w-full justify-start" disabled={busy} onClick={() => void turnOff(factor.id)}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldOff className="h-4 w-4" />}
          Turn off
        </Button>
      </div>
    );
  }

  if (!enrolment) {
    return (
      <div className="space-y-3 px-4 pb-4">
        <p className="px-1 text-xs text-muted">
          A six-digit code from an authenticator app after your password, so a leaked password alone opens nothing. The iPhone's Passwords app can
          keep the codes.
        </p>
        <Button className="w-full justify-start" disabled={busy} onClick={() => void begin()}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
          Set up
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4 px-4 pb-4">
      <ol className="list-decimal space-y-1 pl-5 text-xs text-muted">
        <li>Add AcadKit to your authenticator: scan the code, open the link on this iPhone, or type the key.</li>
        <li>Type the six digits it shows.</li>
      </ol>
      <img src={enrolment.qr} alt="QR code for your authenticator app" className="mx-auto h-44 w-44 rounded-xl bg-white p-2" />
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button variant="secondary" className="flex-1 justify-start" onClick={() => window.location.assign(enrolment.uri)}>
          <Smartphone className="h-4 w-4" />
          Open in Passwords
        </Button>
        <Button
          variant="secondary"
          className="flex-1 justify-start"
          onClick={() => void navigator.clipboard.writeText(enrolment.secret).then(() => toast.success("Key copied"))}
        >
          <Copy className="h-4 w-4" />
          Copy the key
        </Button>
      </div>
      <p className="break-all text-center font-mono text-xs tracking-wider text-muted">
        {grouped(enrolment.secret)}
      </p>
      <CodeForm
        factorId={enrolment.factorId}
        action="Turn on"
        onDone={() => {
          setEnrolment(null);
          toast.success("Two-step sign-in is on");
        }}
      />
    </div>
  );
}
