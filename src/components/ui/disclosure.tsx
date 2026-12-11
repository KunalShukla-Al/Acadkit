import { useId, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown } from "lucide-react";
import { haptic } from "@/lib/utils";

const SPRING = { type: "spring", stiffness: 320, damping: 34 } as const;

/**
 * A row that folds its body away: the row says what's inside (a count, the
 * dates), and a tap grows the body in on a spring.
 */
export function Disclosure({
  title,
  detail,
  icon,
  aside,
  defaultOpen = false,
  children,
}: {
  title: string;
  detail?: ReactNode;
  /** A Glyph, before the title. */
  icon?: ReactNode;
  /** A glance at what's folded away, beside the chevron while shut. */
  aside?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const body = useId();
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={body}
        onClick={() => {
          haptic();
          setOpen((o) => !o);
        }}
        className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-surface-2/50"
      >
        {icon}
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold">{title}</span>
          {detail && <span className="mt-0.5 block truncate text-xs text-muted">{detail}</span>}
        </span>
        <AnimatePresence initial={false}>
          {!open && aside && (
            <motion.span key="aside" initial={{ opacity: 0, x: 6 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 6 }} transition={SPRING}>
              {aside}
            </motion.span>
          )}
        </AnimatePresence>
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={SPRING} className="shrink-0 text-muted">
          <ChevronDown className="h-4 w-4" />
        </motion.span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={body}
            key="body"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={SPRING}
            className="overflow-hidden"
          >
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
