import { lazy, Suspense } from "react";
import { Link, useLocation } from "react-router-dom";
import { motion } from "motion/react";
import { Search, Sparkles } from "lucide-react";
import { NAV_ITEMS, type NavItem } from "@/components/layout/nav-items";
import { DayOrderChip } from "@/components/layout/day-order-chip";
import { CalendarButton } from "@/components/layout/calendar-button";
import { MoreButton } from "@/components/layout/corner";
import { screenOf } from "@/lib/screens";
import { OPEN_JUMP } from "@/hooks/useCommandJump";
import { cn } from "@/lib/utils";

const row = (active: boolean) =>
  cn(
    "relative flex w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-semibold transition-colors",
    active ? "text-accent" : "text-muted hover:bg-surface-2/70 hover:text-ink"
  );

function Pill() {
  return (
    <motion.span
      layoutId="sidebar-pill"
      data-nav-pill
      className="absolute inset-0 rounded-2xl bg-accent/10"
      transition={{ type: "spring", stiffness: 450, damping: 35 }}
    />
  );
}

function Item({ item, active }: { item: NavItem; active: boolean }) {
  return (
    <Link to={item.to} aria-current={active ? "page" : undefined}>
      <span className={row(active)}>
        {active && <Pill />}
        <item.icon className="relative z-10 h-[18px] w-[18px]" strokeWidth={2.2} />
        <span className="relative z-10">{item.label}</span>
      </span>
    </Link>
  );
}

const DeskChip = lazy(() => import("@/components/layout/desk-chip").then((m) => ({ default: m.DeskChip })));

/** The Mac's sidebar: the day order and the Desk, then the five tabs, each lit for every page it holds. */
export function Sidebar() {
  const { pathname } = useLocation();
  return (
    <aside className="sticky top-0 hidden h-dvh flex-col border-r bg-surface/50 px-4 py-6 lg:flex">
      <div className="flex items-center gap-2.5 px-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-brand text-brand-ink shadow-pop">
          <Sparkles className="h-[18px] w-[18px]" />
        </div>
        <span className="text-lg font-extrabold tracking-tight">AcadKit</span>
      </div>

      <div className="mt-6 space-y-2 px-1">
        <DayOrderChip expanded />
        <Suspense fallback={null}>
          <DeskChip wide />
        </Suspense>
        <CalendarButton wide />
        <MoreButton />
        <button
          type="button"
          aria-keyshortcuts="Meta+K Control+K"
          onClick={() => window.dispatchEvent(new Event(OPEN_JUMP))}
          className="flex w-full items-center gap-2 rounded-2xl px-3.5 py-2 text-sm font-semibold text-muted transition-colors hover:bg-surface-2/70 hover:text-ink"
        >
          <Search className="h-4 w-4 shrink-0" strokeWidth={2.2} />
          <span className="flex-1 text-left">Jump to…</span>
          <kbd className="rounded-md bg-surface-2 px-1.5 py-0.5 text-[11px] font-bold">⌘K</kbd>
        </button>
      </div>

      <nav className="mt-6 flex flex-1 flex-col gap-1" aria-label="Primary">
        {NAV_ITEMS.map((i) => (
          <Item key={i.to} item={i} active={screenOf(pathname) === screenOf(i.to)} />
        ))}
      </nav>
    </aside>
  );
}
