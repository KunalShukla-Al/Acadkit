import { Crown } from "lucide-react";
import { Dot } from "@/components/ui/misc";
import { MIN_ATTENDANCE, type SubjectAttendance } from "@acadkit/core/attendance";
import { AnimatedNumber } from "@/components/viz/animated-number";
import { buildWallet } from "@/lib/bunkWallet";
import { useSurvivalPlan } from "@/hooks/useSurvivalPlan";
import { formatDate } from "@acadkit/core/dates";
import { COPY } from "@/lib/copy";
import { say, VOICE } from "@/lib/voice";
import { useTone } from "@/hooks/useTone";
import { cn } from "@/lib/utils";

/** A subject with this many skips to spare turns black and gold. */
const ROYAL = 12;
const ROYAL_LOOK = { background: "#0f0f0f", color: "#f5c518" };

/** Skips as a balance you spend, not a statistic you read. */
export function BunkWallet({ stats }: { stats: SubjectAttendance[] }) {
  const tone = useTone();
  const wallet = buildWallet(stats);
  const plan = useSurvivalPlan();

  /** The last date each subject can be missed. */
  const skipBy = new Map(
    (plan?.subjects ?? []).map((o) => [o.subject.id, o.lastSkippable])
  );

  if (wallet.empty) {
    return (
      <section className="card p-5">
        <Header tone={tone} />
        <p className="mt-2 text-sm font-medium text-muted">{say(VOICE.walletEmpty, tone)}</p>
      </section>
    );
  }

  return (
    <section className="card overflow-hidden">
      <div className="flex items-end justify-between gap-4 border-b px-5 py-4">
        <div>
          <Header tone={tone} />
          {wallet.left === 0 ? (
            <p className="mt-1 text-lg font-extrabold">{say(VOICE.walletBroke, tone)}</p>
          ) : (
            <p className="mt-1 flex items-baseline gap-1.5">
              <span className="text-3xl font-extrabold tabular">
                <AnimatedNumber value={wallet.left} />
              </span>
              <span className="text-sm font-semibold text-muted">
                {say(VOICE.walletUnit, tone, wallet.left)}
              </span>
            </p>
          )}
        </div>
        <p className="pb-1 text-xs font-semibold text-muted">
          {say(VOICE.walletSpent, tone, wallet.spent)}
        </p>
      </div>

      {wallet.credit.length > 0 && (
        <ul className="divide-y">
          {wallet.credit.map(({ subject, left, onEdge }) => {
            const last = skipBy.get(subject.subject.id);
            const royal = left >= ROYAL;
            return (
              <li
                key={subject.subject.id}
                style={royal ? ROYAL_LOOK : undefined}
                className={cn(
                  "flex items-center gap-3 px-5 py-3",
                  // The tensest state in the app used to look like the
                  // dullest: a grey "none" beside a comfortable subject.
                  onEdge && "bg-warn/[0.07]"
                )}
              >
                <Dot color={subject.subject.color_hex} className="shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-1 text-sm font-bold">{subject.subject.name}</span>
                  {onEdge ? (
                    <span className="mt-0.5 block text-[11px] font-bold text-warn-deep">
                      {COPY.onTheEdge()}
                    </span>
                  ) : last ? (
                    <span className={cn("mt-0.5 block text-[11px] font-medium", !royal && "text-muted")}>
                      {COPY.skipBy(formatDate(last, { day: "numeric", month: "short" }))}
                    </span>
                  ) : null}
                </span>
                {royal && <Crown aria-hidden className="h-4 w-4 shrink-0" />}
                {/* A count, not a row of dots; it springs down when a skip is spent. */}
                <span
                  className={cn(
                    "shrink-0 text-lg font-extrabold tabular",
                    left === 0 && (onEdge ? "text-warn-deep" : "text-muted")
                  )}
                >
                  <AnimatedNumber value={left} />
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {wallet.debt.length > 0 && (
        <div className="border-t bg-bad/6">
          <p className="px-5 pb-1 pt-3 eyebrow text-bad-deep">
            {say(VOICE.walletDebt, tone)}
          </p>
          <ul className="divide-y divide-bad/10">
            {wallet.debt.map(({ subject, owed }) => (
              <li key={subject.subject.id} className="flex items-center gap-3 px-5 py-3">
                <Dot color={subject.subject.color_hex} className="shrink-0" />
                <span className="line-clamp-1 min-w-0 flex-1 text-sm font-bold">
                  {subject.subject.name}
                </span>
                {/* Which bar this row is counting against. Without it a
                    subject on ML looks like it is being let off, when it
                    is being measured against a different, real rule. */}
                {subject.min !== MIN_ATTENDANCE && (
                  <span className="shrink-0 rounded-md bg-surface-2 px-1.5 py-0.5 text-[11px] font-bold text-muted">
                    ML {subject.min}%
                  </span>
                )}
                <span className="shrink-0 text-xs font-bold text-bad-deep">
                  {COPY.walletOwed(owed)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function Header({ tone }: { tone: ReturnType<typeof useTone> }) {
  return (
    <p
      className={cn(
        "eyebrow text-muted"
      )}
    >
      {say(VOICE.walletTitle, tone)}
    </p>
  );
}
