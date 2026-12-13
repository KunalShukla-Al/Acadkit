import { Link } from "react-router-dom";
import { NotebookPen } from "lucide-react";
import { useSettings } from "@/hooks/useData";
import { useTone } from "@/hooks/useTone";
import { say, VOICE } from "@/lib/voice";
import { useAppStore } from "@/store/app";

/**
 * Today's title: a greeting by the hour. The brutalist voice prints the
 * line it's correcting above it, struck out. The tracker opens from beside it.
 */
export function Greeting() {
  const tone = useTone();
  const { data: settings } = useSettings();
  const local = useAppStore((s) => s.name);
  const name = (settings?.name || local || "").trim().split(/\s+/)[0];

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
      <Link
        to="/tracker"
        aria-label="Tracker"
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface-2/70 text-ink transition-colors hover:bg-surface-2"
      >
        <NotebookPen className="h-5 w-5" strokeWidth={2.2} aria-hidden />
      </Link>
    </div>
  );
}
