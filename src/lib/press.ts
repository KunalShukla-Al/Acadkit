import type { Transition } from "motion/react";

/** How anything tappable gives under a finger: in on a spring, and back. Reduce Motion skips it (MotionConfig in App.tsx). */
export const PRESS_SPRING: Transition = { type: "spring", stiffness: 500, damping: 30 };

/** A button's press. */
export const PRESS = { scale: 0.96, transition: PRESS_SPRING };

/** A full-width row's press: a wide box moves further for the same scale, so it scales less. */
export const PRESS_ROW = { scale: 0.98, transition: PRESS_SPRING };
