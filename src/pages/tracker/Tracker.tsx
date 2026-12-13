import { Suspense, useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { motion } from "motion/react";
import { LockScreen } from "@/components/tracker/lock";
import { Skeleton } from "@/components/ui/misc";
import { Segmented } from "@/components/ui/segmented";
import { useLockGate } from "@/hooks/useLockGate";
import { useSwipe } from "@/hooks/useSwipe";
import { slideTransition, slideVariants } from "@/lib/slide";
import { haptic } from "@/lib/utils";

type Screen = "today" | "week" | "patterns";

/** In swipe order, the same as the bar. */
const SCREENS: { value: Screen; label: string; to: string }[] = [
  { value: "today", label: "Today", to: "/tracker" },
  { value: "week", label: "Week", to: "/tracker/week" },
  { value: "patterns", label: "Patterns", to: "/tracker/patterns" },
];

const order = (screen: Screen) => SCREENS.findIndex((s) => s.value === screen);

/** A past day is Today's page on another date, so Today stays lit. */
function trackerScreen(pathname: string): Screen {
  if (pathname.startsWith("/tracker/week")) return "week";
  if (pathname.startsWith("/tracker/patterns")) return "patterns";
  return "today";
}

/**
 * The tracker: Today's entry, the weekly totals, and the patterns with
 * every day logged, under one bar and a swipe apart, all kept on this
 * device (lib/trackerStore.ts).
 * With the lock on it opens with Face ID or Touch ID, as Money does (useLockGate).
 */
export default function Tracker() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { ready, lock, locked } = useLockGate();

  // A page slides in from the side it sits on; the first is just there.
  // Ends are walls, as on the app's other swipeable pages.
  const screen = trackerScreen(pathname);
  const [first] = useState(screen);
  const [slide, setSlide] = useState({ screen, dir: 0 });
  if (slide.screen !== screen) setSlide({ screen, dir: order(screen) > order(slide.screen) ? 1 : -1 });
  const go = (step: number) => {
    const next = SCREENS[order(screen) + step];
    if (!next) return;
    haptic();
    navigate(next.to);
  };
  const swipe = useSwipe(
    () => go(1),
    () => go(-1)
  );

  if (!ready) return <Skeleton className="mx-auto h-64 max-w-2xl" />;
  if (lock && locked) return <LockScreen lock={lock} title="Tracker" />;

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
          className="sm:ml-auto sm:w-80"
        />
      </div>
      <motion.div
        key={screen}
        custom={slide.dir}
        variants={slideVariants}
        initial={screen !== first ? "enter" : false}
        animate="center"
        transition={slideTransition}
        data-swipe
        {...swipe}
      >
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
          <Outlet />
        </Suspense>
      </motion.div>
    </div>
  );
}
