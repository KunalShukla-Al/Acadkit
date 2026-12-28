import { lazy, Suspense } from "react";
import { Link, Navigate, useLocation, useOutlet } from "react-router-dom";
import { Sparkles } from "lucide-react";
import { Corner } from "@/components/layout/corner";
import { BottomNav } from "@/components/layout/bottom-nav";
import { Sidebar } from "@/components/layout/sidebar";
import { OfflineBanner } from "@/components/layout/offline-banner";
import { Skeleton } from "@/components/ui/misc";
import { useSync } from "@/hooks/useSync";
import { useAutoMarkRunner } from "@/hooks/useAutoMark";
import { useThemeSync } from "@/hooks/useThemeSync";
import { useScrollReset } from "@/hooks/useScrollReset";
import { useFreeDayWatch } from "@/hooks/useFreeDayWatch";
import { useActiveDay } from "@/hooks/useActiveDay";
import { usePushKeyMove } from "@/hooks/usePush";
import { useTomorrowOffline } from "@/hooks/useTomorrowOffline";
import { usePinKeeper } from "@/hooks/useOfflinePins";
import { movedTo } from "@/lib/screens";
import { useCommandJump } from "@/hooks/useCommandJump";

/** ⌘K: loaded ahead on a Mac (useCommandJump), else when it first opens. */
const loadJump = () => import("@/components/layout/command-jump");
const CommandJump = lazy(loadJump);
import { cn } from "@/lib/utils";

// The chip reads the whole run-up plan, so it loads on its own, just after the page.
const DeskChip = lazy(() => import("@/components/layout/desk-chip").then((m) => ({ default: m.DeskChip })));

function PageFallback() {
  return (
    <div className="space-y-4 pt-2">
      <Skeleton className="h-9 w-44" />
      <Skeleton className="h-40 w-full" />
      <Skeleton className="h-28 w-full" />
      <Skeleton className="h-28 w-full" />
    </div>
  );
}

/**
 * Every signed-in page sits in this: the sidebar on a Mac; on a phone the
 * name and the Desk above, the five tabs below, and the corner on top
 * of them. A new page simply replaces the last; things move only when
 * something on the page changes.
 */
export function AppShell() {
  useSync();
  useAutoMarkRunner();
  useThemeSync();
  useScrollReset();
  useFreeDayWatch();
  useActiveDay();
  usePushKeyMove();
  useTomorrowOffline();
  usePinKeeper();
  const location = useLocation();
  const outlet = useOutlet();
  const [jump, setJump] = useCommandJump(loadJump);
  // Study with a file open beside its list takes the window's whole width (Files.tsx shows it only on a wide window).
  const splitStudy = location.pathname === "/study" && new URLSearchParams(location.search).has("open");
  // A coding problem keeps its text beside the editor.
  const workbench = location.pathname.startsWith("/desk/code/");

  // A link to a page that moved into a screen (a notification, a bookmark) lands on its screen and tab.
  const moved = movedTo(location.pathname, location.search, location.hash);
  if (moved) return <Navigate to={moved} replace />;

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[256px_1fr]">
      <Sidebar />

      <div className="flex min-w-0 flex-col">
        {/* The phone's top bar: the name and the Desk; the five tabs are below, and the corner opens the calendar (held, its menu). */}
        <header className="glass sticky top-0 z-30 border-b pt-safe-t lg:hidden">
          <div className="flex items-center justify-between px-4 py-2">
              <Link to="/" className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand text-brand-ink">
                  <Sparkles className="h-4 w-4" />
                </span>
                <span className="text-[17px] font-extrabold tracking-tight">AcadKit</span>
              </Link>
            <div className="flex items-center gap-2">
              <Suspense fallback={null}>
                <DeskChip />
              </Suspense>
            </div>
          </div>
        </header>

        <OfflineBanner />

        <main className={cn("relative mx-auto w-full flex-1 px-4 pb-32 pt-4 lg:px-10 lg:pb-16 lg:pt-8", splitStudy ? "max-w-none" : workbench ? "max-w-7xl" : "max-w-5xl")}>
          <Suspense fallback={<PageFallback />}>{outlet}</Suspense>
        </main>

        <BottomNav />
      </div>

      <Corner />
      {jump && (
        <Suspense fallback={null}>
          <CommandJump onClose={() => setJump(false)} />
        </Suspense>
      )}
    </div>
  );
}
