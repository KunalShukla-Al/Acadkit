import { Button } from "@/components/ui/button";
import { formatDate } from "@acadkit/core/dates";
import type { Review } from "@/lib/tracker";

/** Six weeks in: a plain prompt to look back, with where to get help. */
export function ReviewCard({ review, onDone }: { review: Review; onDone: () => void }) {
  return (
    <section aria-labelledby="review-title" className="card space-y-3 p-4">
      <div>
        <h2 id="review-title" className="text-base font-bold">
          Six-week review
        </h2>
        <p className="mt-0.5 text-xs text-muted">Started {formatDate(review.startDate, { year: "numeric" })}</p>
      </div>
      <p className="tabular text-sm">
        Habit, week of {formatDate(review.firstWeek.start)}: {review.firstWeek.habit}. Week of {formatDate(review.lastWeek.start)}:{" "}
        {review.lastWeek.habit}.
      </p>
      {(review.firstWeek.urges > 0 || review.lastWeek.urges > 0) && (
        <p className="tabular text-sm">
          Acted on urges: {review.firstWeek.habit} of {review.firstWeek.habit + review.firstWeek.urges}, then {review.lastWeek.habit} of{" "}
          {review.lastWeek.habit + review.lastWeek.urges}.
        </p>
      )}
      <ul className="list-disc space-y-1 pl-5 text-sm">
        <li>Has Habit dropped clearly?</li>
        <li>Am I feeling more in control?</li>
      </ul>
      <p className="text-sm">If not, consider talking to a professional.</p>
      <p className="text-sm font-semibold">
        Tele-MANAS:{" "}
        <a href="tel:14416" className="underline underline-offset-2">
          14416
        </a>{" "}
        (free, 24/7)
      </p>
      <Button type="button" variant="secondary" size="sm" onClick={onDone}>
        Mark as reviewed
      </Button>
    </section>
  );
}
