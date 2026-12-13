import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { CalendarDays, MoreHorizontal, Star } from "lucide-react";
import { useToday } from "@/hooks/useToday";
import { CornerMark } from "@/components/layout/corner-mark";
import { cornerBox } from "@/components/layout/corner-shape";
import { cn, haptic } from "@/lib/utils";

// The menu and the calendar load on their own; a finger on the corner starts both downloads.
const importMenu = () => import("@/components/layout/corner-menu");
type MenuComponent = Awaited<ReturnType<typeof importMenu>>["default"];
/** The menu once its code is in, so every later open is immediate. */
let menuComponent: MenuComponent | null = null;
const loadMenu = () => importMenu().then((m) => (menuComponent = m.default));
const loadCalendar = () => import("@/pages/Calendar");

/** What the More buttons send the corner, which owns the menu. */
const OPEN_MORE = "acadkit:open-more";

/** How long a press on the corner is held before it opens the menu instead of the calendar. */
const HOLD_MS = 450;

/**
 * The corner: a lime squircle floating in the bottom-right (corner-shape.ts),
 * above the tab bar on a phone (`--nav-h`, which the bar keeps), carrying
 * today's Day Order (a star on a day without classes) under a calendar
 * glyph, which says what a tap opens: the calendar, the page I open most. Held, or from More in the Mac's sidebar,
 * it grows into a card of the pages used now and then (History, Settings;
 * `corner-menu.tsx`), and it turns into that card's close button.
 * The Desk hides it, since its own controls sit in that corner; the menu
 * still opens there from the Mac's More.
 */
export function Corner() {
  const navigate = useNavigate();
  const onDesk = useLocation().pathname.startsWith("/desk");
  const { today } = useToday();
  const dayOrder = today.kind === "working" ? today.dayOrder : null;
  const [open, setOpen] = useState(false);
  // The menu, once its code is in; it stays mounted from then on, so closing can play out.
  const [Menu, setMenu] = useState<MenuComponent | null>(null);
  const corner = useRef<HTMLButtonElement>(null);
  const hold = useRef<number | undefined>(undefined);
  // Set when a hold opened the menu, so the click that ends the press doesn't also open the calendar.
  const held = useRef(false);

  /**
   * The corner hides only once the menu is ready to draw over it in the same frame. With nothing
   * under a held finger, a phone takes the hold for the page behind: it selects text or taps a button.
   */
  function openMenu() {
    haptic();
    const show = (loaded: MenuComponent) => {
      setMenu(() => loaded);
      setOpen(true);
    };
    if (menuComponent) show(menuComponent);
    else void loadMenu().then(show);
  }

  useEffect(() => {
    window.addEventListener(OPEN_MORE, openMenu);
    return () => window.removeEventListener(OPEN_MORE, openMenu);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      corner.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const release = () => window.clearTimeout(hold.current);

  return (
    <>
      <button
        ref={corner}
        type="button"
        aria-label={`${dayOrder ? `Day Order ${dayOrder}. ` : ""}Calendar. Hold for history and settings`}
        // While the menu is open its own close button sits exactly here.
        aria-hidden={open || undefined}
        tabIndex={open ? -1 : undefined}
        onPointerDown={() => {
          void loadCalendar();
          void loadMenu();
          held.current = false;
          release();
          hold.current = window.setTimeout(() => {
            held.current = true;
            openMenu();
          }, HOLD_MS);
        }}
        onPointerUp={release}
        onPointerLeave={release}
        onPointerCancel={release}
        onContextMenu={(e) => {
          e.preventDefault();
          release();
          if (!held.current) openMenu();
          held.current = true;
        }}
        onClick={() => {
          if (held.current) {
            held.current = false;
            return;
          }
          haptic();
          navigate("/calendar");
        }}
        style={cornerBox}
        className={cn(
          "fixed z-40 touch-manipulation select-none bg-brand text-brand-ink transition-[transform,opacity] [-webkit-touch-callout:none] active:scale-95",
          open && "pointer-events-none opacity-0",
          onDesk && "hidden"
        )}
      >
        <CornerMark>
          <span className="flex flex-col items-center gap-0.5">
            <CalendarDays className="h-3.5 w-3.5 opacity-75" strokeWidth={2.6} data-calendar-cue />
            {dayOrder ? (
              <span className="font-display text-[22px] font-bold leading-none tabular">{dayOrder}</span>
            ) : (
              <Star className="h-[18px] w-[18px]" strokeWidth={2.4} fill="currentColor" />
            )}
          </span>
        </CornerMark>
      </button>

      {Menu && (
        <Menu
          open={open}
          onClose={() => {
            setOpen(false);
            corner.current?.focus();
          }}
          onPick={(to) => {
            haptic();
            setOpen(false);
            navigate(to);
          }}
        />
      )}
    </>
  );
}

/** Opens the corner's menu from the Mac's sidebar, for a click or a keyboard; on a phone, the corner held is the way in. */
export function MoreButton() {
  return (
    <button
      type="button"
      aria-label="More: history, tracker and settings"
      onPointerDown={() => void loadMenu()}
      onClick={() => window.dispatchEvent(new Event(OPEN_MORE))}
      className="flex w-full items-center gap-2 rounded-2xl bg-surface-2/70 px-3.5 py-2.5 text-sm font-bold text-ink transition-colors hover:bg-surface-2"
    >
      <MoreHorizontal className="h-5 w-5 shrink-0" strokeWidth={2.2} />
      <span className="flex-1 text-left">More</span>
    </button>
  );
}
