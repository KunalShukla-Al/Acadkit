import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, Copy, KeyRound, Loader2, PowerOff } from "lucide-react";
import { toast } from "sonner";
import { deleteAssistantKey, fetchAssistantKey, makeAssistantKey, setAssistantMoney, type AssistantKey } from "@/api/assistant";
import { Button } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import { Glyph } from "@/components/ui/misc";
import { Switch } from "@/components/ui/switch";
import { usePin } from "@/hooks/useData";
import { useDialog } from "@/hooks/useDialog";
import { connectorAddress, setupMessage } from "@/lib/assistant";

const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

async function copy(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`${what} copied`);
  } catch {
    toast.error("Couldn't copy. The browser didn't allow it.");
  }
}

/** Letting an AI assistant such as Muse read AcadKit: one key, what it reaches, and how to hand it over. */
export function AssistantCard() {
  const pin = usePin();
  const qc = useQueryClient();
  const { confirm } = useDialog();
  const queryKey = ["assistant-key", pin];
  const query = useQuery({ queryKey, queryFn: () => fetchAssistantKey(pin) });
  const key = query.data ?? null;
  const keep = (next: AssistantKey | null) => qc.setQueryData(queryKey, next);

  const make = useMutation({
    mutationFn: () => makeAssistantKey(pin),
    onSuccess: keep,
    onError: () => toast.error("Couldn't make a key. Check your connection and try again."),
  });
  const money = useMutation({
    mutationFn: (on: boolean) => setAssistantMoney(pin, on),
    onSuccess: (_, on) => key && keep({ ...key, money: on }),
    onError: () => toast.error("Couldn't change it. Check your connection and try again."),
  });
  const off = useMutation({
    mutationFn: () => deleteAssistantKey(pin),
    onSuccess: () => keep(null),
    onError: () => toast.error("Couldn't turn it off. Check your connection and try again."),
  });

  async function onMoney(on: boolean) {
    const ok =
      !on ||
      (await confirm({
        title: "Let it read Money?",
        body: "The assistant could then read every payment, who it went to, and your budget. Its company receives what it reads.",
        confirmLabel: "Let it read Money",
      }));
    if (ok) money.mutate(on);
  }

  async function onTurnOff() {
    const ok = await confirm({
      title: "Turn off this key?",
      body: "The assistant stops reading AcadKit at once. To use it again, make a new key and give it that one.",
      confirmLabel: "Turn off",
      destructive: true,
    });
    if (ok) off.mutate();
  }

  const detail = query.isError
    ? "Couldn't check. Are you online?"
    : query.isLoading
      ? "Checking"
      : !key
        ? "Off"
        : key.last_used_at
          ? `On, last used ${when(key.last_used_at)}`
          : "On, not used yet";

  return (
    <div className="card overflow-hidden p-0">
      <Disclosure icon={<Glyph icon={Bot} />} title="Muse and other assistants" detail={detail}>
        {!key ? (
          <div className="space-y-3 px-4 pb-4">
            <p className="px-1 text-xs text-muted">
              A key lets an AI assistant read your classes, attendance, marks, tests, study plan and study files. It can't change anything. What it
              reads goes to the company behind it, which is Meta for Muse.
            </p>
            <Button className="w-full justify-start" disabled={make.isPending || !query.isSuccess} onClick={() => make.mutate()}>
              {make.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
              Make a key
            </Button>
          </div>
        ) : (
          <div className="space-y-4 px-4 pb-4">
            <ol className="list-decimal space-y-1 pl-5 text-xs text-muted">
              <li>Copy the message and send it to Muse in a new chat.</li>
              <li>When Muse opens its secure box for the key, copy the key and paste it there. Never put it in the chat.</li>
            </ol>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button className="justify-start sm:flex-1" onClick={() => void copy(setupMessage(connectorAddress()), "Message")}>
                <Copy className="h-4 w-4" />
                Copy the message
              </Button>
              <Button variant="secondary" className="justify-start sm:flex-1" onClick={() => void copy(key.token, "Key")}>
                <KeyRound className="h-4 w-4" />
                Copy the key
              </Button>
            </div>
            <div className="flex items-center gap-3 border-t pt-4">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold">Let it read Money</p>
                <p className="mt-0.5 text-xs text-muted">Payments, budget and subscriptions</p>
              </div>
              <Switch checked={key.money} onChange={(on) => (money.isPending ? undefined : void onMoney(on))} label="Let it read Money" tone="accent" />
            </div>
            <Button variant="secondary" className="w-full justify-start text-bad-deep" disabled={off.isPending} onClick={() => void onTurnOff()}>
              {off.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <PowerOff className="h-4 w-4" />}
              Turn off
            </Button>
          </div>
        )}
      </Disclosure>
    </div>
  );
}
