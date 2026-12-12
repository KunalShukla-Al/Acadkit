import { useState } from "react";
import type { Mark } from "@acadkit/core/types";
import { RollingNumber } from "@/components/primitives/rolling-number";
import { useElementWidth } from "@/hooks/useElementWidth";
import { inTestOrder, runningPercents, tickerMove } from "@/lib/testOrder";
import { cn } from "@/lib/utils";

const PAD = 5;

/**
 * A subject's internals as a ticker: the marks so far, the move in its percentage since the first
 * test, and a line of the running percentage after each test, so the arrow is always the line's end
 * against its start. Tap or drag along the line to read one test's own score.
 */
export function SubjectTicker({
  tests: given,
  color,
  obtained,
  max,
}: {
  tests: Mark[];
  color: string;
  /** Internals so far and what they're out of, as the card counts them. */
  obtained: number;
  max: number;
}) {
  const [picked, setPicked] = useState<number | null>(null);
  if (given.length === 0) return null;

  const tests = inTestOrder(given);
  const running = runningPercents(tests);
  const test = picked !== null ? tests[picked] : null;

  return (
    <div className="mt-3 flex items-end gap-3">
      <div className="min-w-0 flex-1">
        <p className="eyebrow text-muted">{test ? test.label : "Internals so far"}</p>
        <p className="text-2xl font-extrabold tabular">
          {test ? test.marks_obtained : <RollingNumber value={obtained} decimals={2} trim />}
          <span className="text-base font-bold text-muted">/{test ? test.max_marks : max}</span>
        </p>
        <p className="text-xs font-semibold text-muted">{test ? "tap it again for all tests" : <Since tests={tests} running={running} />}</p>
      </div>
      {tests.length > 1 && <Spark scores={running} labels={tests.map((m) => m.label)} color={color} at={picked} onPick={setPicked} />}
    </div>
  );
}

/** The ticker for a small tile: the percentage, its move, and the line, read-only. */
export function MiniTicker({ tests: given, color }: { tests: Mark[]; color: string }) {
  const [ref, w] = useElementWidth<HTMLDivElement>();
  if (given.length === 0) return null;

  const tests = inTestOrder(given);
  const running = runningPercents(tests);
  return (
    <>
      <p className="mt-1.5 text-lg font-extrabold tabular">{running[running.length - 1].toFixed(1)}%</p>
      <p className="text-[11px] font-semibold text-muted">
        <Since tests={tests} running={running} />
      </p>
      {tests.length > 1 && (
        <div ref={ref} className="mt-1.5">
          {w > 0 && <Line scores={running} color={color} w={w} h={22} at={null} />}
        </div>
      )}
    </>
  );
}

/** "▲ +3.3% since CT1": the move in the running percentage. "after CT1" with one test. */
function Since({ tests, running }: { tests: Mark[]; running: number[] }) {
  if (tests.length < 2) return <>after {tests[0].label}</>;
  const move = tickerMove(running);
  return (
    <>
      <span className={cn("font-bold tabular", move.dir === "up" ? "text-good-deep" : move.dir === "down" ? "text-bad-deep" : "text-muted")}>
        {move.dir === "up" ? "▲ +" : move.dir === "down" ? "▼ −" : "■ "}
        {move.delta.toFixed(1)}%
      </span>{" "}
      since {tests[0].label}
    </>
  );
}

/** The running percentages as a line with a square at each test; `at` draws one larger. */
function Line({ scores, color, w, h, at }: { scores: number[]; color: string; w: number; h: number; at: number | null }) {
  const lo = Math.min(...scores);
  const hi = Math.max(...scores);
  const span = Math.max(10, hi - lo);
  const x = (i: number) => PAD + (i * (w - 2 * PAD)) / (scores.length - 1);
  const y = (v: number) => PAD + ((hi + (span - (hi - lo)) / 2 - v) * (h - 2 * PAD)) / span;
  const small = h < 30 ? 5 : 6;
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden className="block">
      <polyline
        points={scores.map((v, i) => `${x(i)},${y(v)}`).join(" ")}
        fill="none"
        strokeWidth={h < 30 ? 2 : 2.5}
        strokeLinejoin="round"
        style={{ stroke: color }}
      />
      {scores.map((v, i) => {
        const s = i === at ? 9 : small;
        return (
          <rect
            key={i}
            x={x(i) - s / 2}
            y={y(v) - s / 2}
            width={s}
            height={s}
            strokeWidth={1.5}
            className="stroke-ink dark:stroke-bg"
            style={{ fill: color }}
          />
        );
      })}
    </svg>
  );
}

function Spark({
  scores,
  labels,
  color,
  at,
  onPick,
}: {
  scores: number[];
  labels: string[];
  color: string;
  at: number | null;
  onPick: (i: number | null) => void;
}) {
  const [ref, w] = useElementWidth<HTMLDivElement>();
  const nearest = (clientX: number, el: Element) => {
    const step = (w - 2 * PAD) / (scores.length - 1);
    return Math.max(0, Math.min(scores.length - 1, Math.round((clientX - el.getBoundingClientRect().left - PAD) / step)));
  };

  return (
    <div
      ref={ref}
      role="slider"
      tabIndex={0}
      aria-label="Test scores"
      aria-valuemin={0}
      aria-valuemax={scores.length - 1}
      aria-valuenow={at ?? scores.length - 1}
      aria-valuetext={at === null ? "all tests" : `after ${labels[at]}: ${scores[at].toFixed(1)}%`}
      className="w-28 shrink-0 touch-pan-y rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ink"
      onKeyDown={(e) => {
        const from = at ?? scores.length;
        if (e.key === "ArrowLeft") onPick(Math.max(0, from - 1));
        else if (e.key === "ArrowRight") onPick(from + 1 >= scores.length ? null : from + 1);
        else if (e.key === "Escape") onPick(null);
        else return;
        e.preventDefault();
      }}
      // Reading a test never starts the page's swipe between views; tapping the read test again lets go.
      onPointerDown={(e) => {
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        const i = nearest(e.clientX, e.currentTarget);
        onPick(i === at ? null : i);
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) onPick(nearest(e.clientX, e.currentTarget));
      }}
      onPointerUp={(e) => e.stopPropagation()}
    >
      {w > 0 && <Line scores={scores} color={color} w={w} h={34} at={at} />}
    </div>
  );
}
