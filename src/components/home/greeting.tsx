import { useEffect } from "react";
import { Link } from "react-router-dom";
import { IndianRupee, NotebookPen, type LucideIcon } from "lucide-react";
import { useSettings } from "@/hooks/useData";
import { useTone } from "@/hooks/useTone";
import { unlockOnce } from "@/lib/trackerLock";
import { trackerStore } from "@/lib/trackerStore";
import { say, VOICE } from "@/lib/voice";
import { useAppStore } from "@/store/app";

/**
 * Tracker's or Money's button. With the tracker's lock on, the tap itself
 * asks for Face ID, since Safari asks only from a tap.
 */
function LockedLink({ to, label, icon: Icon }: { to: string; label: string; icon: LucideIcon }) {
  return (
    <Link
      to={to}
      aria-label={label}
      onClick={() => {
        const { lock } = trackerStore().get();
        if (lock) void unlockOnce(lock);
      }}
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface-2/70 text-ink transition-colors hover:bg-surface-2"
    >
      <Icon className="h-5 w-5" strokeWidth={2.2} aria-hidden />
    </Link>
  );
}

/**
 * Today's title: a greeting by the hour. The brutalist voice prints the
 * line it's correcting above it, struck out. Tracker and Money open from
 * beside it.
 */
export function Greeting() {
  const tone = useTone();
  const { data: settings } = useSettings();
  const local = useAppStore((s) => s.name);
  const name = (settings?.name || local || "").trim().split(/\s+/)[0];

  // Read now, so the tap knows whether there's a lock without waiting.
  useEffect(() => void trackerStore().load(), []);

  return (
    <div className="flex items-center gap-3 px-1">
      <div className="min-w-0 flex-1">
        {tone === "brutal" && (
          <p aria-hidden className="text-[15px] font-semibold leading-tight text-bad-deep line-through decoration-[1.5px]">
            welcome back, scholar
          </p>
        )}
        <h1 className="text-2xl font-extrabold tracking-tight lg:text-3xl">{say(VOICE.greeting, tone, new Date().getHours(), name)}</h1>
      </div>
      <div className="flex shrink-0 gap-2">
        <LockedLink to="/money" label="Money" icon={IndianRupee} />
        <LockedLink to="/tracker" label="Tracker" icon={NotebookPen} />
      </div>
    </div>
  );
}
