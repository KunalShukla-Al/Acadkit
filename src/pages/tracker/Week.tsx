import { toast } from "sonner";
import { SettledField } from "@/components/tracker/fields";
import { HabitChart } from "@/components/tracker/habit-chart";
import { Disclosure } from "@/components/ui/disclosure";
import {
  change,
  control,
  LIMITED,
  METRICS,
  PRICED,
  saveLimit,
  savePrice,
  saveTaper,
  saveWeight,
  spent,
  totalLine,
  weekOf,
  weeks,
  type LimitKey,
  taperFor,
  type TrackerData,
  type WeekSummary,
} from "@/lib/tracker";
import { trackerStore, useTracker } from "@/lib/trackerStore";
import { useMoneyOnDevice } from "@/hooks/useMoney";
import { trackerSpend, type TrackerSpend } from "@/lib/money";
import { addDays, formatDate, parseISODate, todayISO } from "@acadkit/core/dates";

function save(change: (data: TrackerData) => TrackerData) {
  trackerStore()
    .update(change)
    .catch(() => toast.error("Couldn't save on this device"));
}

/** "7–13 Dec", or "28 Dec–3 Jan" across a month. */
function weekRange(start: string): string {
  const end = addDays(start, 6);
  const sameMonth = parseISODate(start).getMonth() === parseISODate(end).getMonth();
  return `${sameMonth ? parseISODate(start).getDate() : formatDate(start)}–${formatDate(end)}`;
}

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/** "Smokes & drinks: ₹420, down ₹60", from Money's paise. */
function spendLine(label: string, now: number, before: number | undefined) {
  const [r, b] = [Math.round(now / 100), before === undefined ? null : Math.round(before / 100)];
  return `${label}: ${rupees(r)}${b === null ? "" : `, ${change(r, b, "", "₹")}`}`;
}

/** "14:05" today, else "12 Dec". */
function asOfLabel(ms: number) {
  const day = new Date(ms).toLocaleDateString("en-CA");
  return day === todayISO() ? new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : formatDate(day);
}

/**
 * A week's totals. With Money reading that week, its Smokes & drinks spending and all spending
 * stand in for the price × count estimate.
 */
function WeekCard({ week, prices, spend, asOf }: { week: WeekSummary; prices: TrackerData["prices"]; spend: TrackerSpend | null; asOf?: number }) {
  const money = spent(week.totals, prices);
  const moneyBefore = week.before ? spent(week.before, prices) : null;
  const acted = control(week.totals);
  return (
    <section aria-label={`Week of ${formatDate(week.start)}`} className="card p-4">
      <h2 className="text-base font-bold">{week.current ? "This week" : weekRange(week.start)}</h2>
      <p className="mt-0.5 text-xs text-muted">
        {week.current
          ? `${weekRange(week.start)}, so far. Compared with the same days last week.`
          : week.before
            ? "Compared with the week before."
            : "Nothing logged the week before."}
      </p>
      <ul className="tabular mt-3 space-y-1.5 text-sm">
        {METRICS.map(({ key, label, unit }) => (
          <li key={key}>
            {totalLine(key === "urges" ? "Urges, didn't act" : label, week.totals[key], week.before ? week.before[key] : null, unit, week.limits[key as LimitKey])}
          </li>
        ))}
        {spend ? (
          <>
            <li>{spendLine("Smokes & drinks", spend.habit, spend.before?.habit)}</li>
            <li>{spendLine("All spending", spend.all, spend.before?.all)}</li>
          </>
        ) : (
          money !== null && (
            <li>
              Spent: {rupees(money)}
              {moneyBefore !== null && `, ${change(money, moneyBefore, "", "₹")}`}
            </li>
          )
        )}
      </ul>
      {acted && <p className="tabular mt-2 text-sm text-muted">{acted}.</p>}
      {spend && asOf !== undefined && <p className="mt-2 text-xs text-muted">Spending from Money, as of {asOfLabel(asOf)}.</p>}
      <div className="mt-3 border-t pt-3">
        <SettledField
          title="Weight"
          label={`Weight, week of ${formatDate(week.start)}, kg`}
          unit="kg"
          decimals
          value={week.weight}
          onSave={(kg) => save((d) => saveWeight(d, week.start, kg))}
        />
        {week.weight !== null && week.weightBefore !== null && (
          <p className="tabular mt-1 text-right text-xs text-muted">{change(week.weight, week.weightBefore, " kg")} from the week before</p>
        )}
      </div>
    </section>
  );
}

/**
 * The weekly limits from this week on, each with an optional taper, and the prices the money line
 * counts with; folded away once set.
 */
function LimitsCard({ data, thisWeek, limits }: { data: TrackerData; thisWeek: string; limits: WeekSummary["limits"] }) {
  const tapers = Object.fromEntries(LIMITED.map(({ key }) => [key, taperFor(data, thisWeek, key)]));
  const set = [
    ...LIMITED.flatMap(({ key, label }) => {
      if (limits[key] === undefined) return [];
      const taper = tapers[key];
      return [`${label} ${limits[key]} a week${taper ? `, down ${taper.step} to ${taper.floor}` : ""}`];
    }),
    ...PRICED.flatMap(({ key, label }) => (data.prices[key] ? [`₹${data.prices[key]} ${label.toLowerCase()}`] : [])),
  ];
  return (
    <div className="card overflow-hidden">
      <Disclosure title="Limits and prices" detail={set.length ? set.join(" · ") : "None set"}>
        <div className="space-y-3 px-4 pb-4">
          <p className="text-xs text-muted">
            A limit holds from this week until you change it. Leave a field blank for none. Down by lowers it that much each week after
            this one, until it reaches Down to. The prices count weeks before Money; Money's spending stands in after.
          </p>
          {LIMITED.map(({ key, label }) => {
            const taper = tapers[key];
            return (
              <div key={key} className="space-y-2">
                <SettledField
                  title={label}
                  label={`${label}, at most a week`}
                  unit="a week"
                  value={limits[key] ?? null}
                  onSave={(n) => save((d) => saveLimit(d, thisWeek, key, n))}
                />
                {limits[key] !== undefined && (
                  <div className="space-y-2 border-l pl-3 text-muted">
                    <SettledField
                      title="Down by"
                      label={`${label}, down by each week`}
                      unit="a week"
                      value={taper?.step ?? null}
                      onSave={(n) => save((d) => saveTaper(d, thisWeek, key, n ? { step: n, floor: taper?.floor ?? 0 } : null))}
                    />
                    {taper && (
                      <SettledField
                        title="Down to"
                        label={`${label}, down to at least`}
                        value={taper.floor}
                        onSave={(n) => save((d) => saveTaper(d, thisWeek, key, { step: taper.step, floor: n ?? 0 }))}
                      />
                    )}
                  </div>
                )}
              </div>
            );
          })}
          <div className="space-y-3 border-t pt-3">
            {PRICED.map(({ key, label }) => (
              <SettledField
                key={key}
                title={label}
                label={`${label}, price in rupees`}
                prefix="₹"
                decimals
                value={data.prices[key] ?? null}
                onSave={(n) => save((d) => savePrice(d, key, n))}
              />
            ))}
          </div>
        </div>
      </Disclosure>
    </div>
  );
}

/** Weekly totals, newest first, with Habit's on a chart above them; the limits sit under this week. */
export default function TrackerWeek() {
  const { data } = useTracker();
  const money = useMoneyOnDevice();
  const today = todayISO();
  const [current, ...earlier] = weeks(data, today);
  const spendOf = (w: WeekSummary) => (money ? trackerSpend(money.entries, money.rules, money.roles, w.start, today) : null);
  return (
    <div className="space-y-4">
      <HabitChart weeks={[current, ...earlier]} />
      <WeekCard week={current} prices={data.prices} spend={spendOf(current)} asOf={money?.asOf} />
      <LimitsCard data={data} thisWeek={weekOf(today)} limits={current.limits} />
      {earlier.map((w) => (
        <WeekCard key={w.start} week={w} prices={data.prices} spend={spendOf(w)} />
      ))}
    </div>
  );
}
