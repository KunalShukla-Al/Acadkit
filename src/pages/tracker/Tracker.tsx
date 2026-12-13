import { Suspense, useEffect, useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { LockScreen } from "@/components/tracker/lock";
import { Skeleton } from "@/components/ui/misc";
import { Segmented } from "@/components/ui/segmented";
import { shouldRelock } from "@/lib/trackerLock";
import { useTracker } from "@/lib/trackerStore";

type Screen = "today" | "week" | "patterns" | "history";

const SCREENS: { value: Screen; label: string; to: string }[] = [
  { value: "today", label: "Today", to: "/tracker" },
  { value: "week", label: "Week", to: "/tracker/week" },
  { value: "patterns", label: "Patterns", to: "/tracker/patterns" },
  { value: "history", label: "History", to: "/tracker/history" },
];

/** A past day opens from History, so it stays lit while one is open. */
function trackerScreen(pathname: string): Screen {
  if (pathname.startsWith("/tracker/week")) return "week";
  if (pathname.startsWith("/tracker/patterns")) return "patterns";
  if (pathname.startsWith("/tracker/history") || pathname.startsWith("/tracker/day")) return "history";
  return "today";
}

export interface TrackerOutlet {
  /** Keeps the section open when the lock is turned on from inside it. */
  keepOpen: () => void;
}

/**
 * The tracker: Today's entry, the weekly totals, the patterns and the
 * History, under one bar, all kept on this device (lib/trackerStore.ts).
 * With the lock on it opens with Face ID or Touch ID, and locks again on
 * leaving or after 30 s in the background.
 */
export default function Tracker() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { ready, lock } = useTracker();
  const [open, setOpen] = useState(false);
  const locked = lock !== null && !open;

  useEffect(() => {
    let hiddenAt: number | null = null;
    const onChange = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      if (shouldRelock(hiddenAt, Date.now())) setOpen(false);
      hiddenAt = null;
    };
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);

  if (!ready) return <Skeleton className="mx-auto h-64 max-w-2xl" />;
  if (locked) return <LockScreen lock={lock} onOpen={() => setOpen(true)} />;

  const screen = trackerScreen(pathname);
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex flex-col gap-3 px-1 sm:flex-row sm:items-center">
        <h1 className="text-2xl font-extrabold tracking-tight lg:text-3xl">Tracker</h1>
        <Segmented
          options={SCREENS}
          value={screen}
          onChange={(v) => navigate(SCREENS.find((s) => s.value === v)!.to)}
          layoutId="tracker-screen"
          size="sm"
          className="sm:ml-auto sm:w-[26rem]"
        />
      </div>
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <Outlet context={{ keepOpen: () => setOpen(true) } satisfies TrackerOutlet} />
      </Suspense>
    </div>
  );
}
