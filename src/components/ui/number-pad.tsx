import { AnimatePresence, motion } from "motion/react";
import { Delete } from "lucide-react";
import { confirmTap } from "@/lib/haptics";
import { KEYS, type PadKey } from "@/lib/numberPad";

/**
 * The digits, a point and delete, grown into the sheet under its number fields. A key keeps the
 * field's focus (it never takes it), and taps like a keyboard's on an iPhone.
 */
export function NumberPad({
  open,
  onKey,
  point = true,
}: {
  open: boolean;
  onKey: (key: PadKey) => void;
  /** Off for whole numbers: the point's cell stays empty, so 0 keeps its place. */
  point?: boolean;
}) {
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          key="pad"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ type: "spring", stiffness: 380, damping: 34 }}
          className="overflow-hidden"
        >
          <div role="group" aria-label="Number pad" className="grid grid-cols-3 gap-2 pt-1">
            {KEYS.map((key) =>
              key === "." && !point ? (
                <span key={key} aria-hidden />
              ) : (
                <motion.button
                  key={key}
                  type="button"
                  aria-label={key === "back" ? "Delete" : key === "." ? "Point" : key}
                  whileTap={{ scale: 0.92 }}
                  onPointerDown={(e) => e.preventDefault()}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    confirmTap(6);
                    onKey(key);
                  }}
                  className="flex h-12 touch-manipulation select-none items-center justify-center rounded-2xl bg-surface-2 text-xl font-bold tabular"
                >
                  {key === "back" ? <Delete aria-hidden className="h-5 w-5" /> : key}
                </motion.button>
              ),
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
