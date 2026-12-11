/**
 * The app's personality: greetings, headings, Wrapped, the skip wallet's flavour. Brutal talks
 * back: lowercase, blunt, a joke where one fits. Quiet keeps to short statements, the number
 * first. Each line is written plain; a register's own line replaces it where it has one.
 *
 * Nothing here reports a state or asks for an action. That copy is in copy.ts, one precise
 * line in every voice. Which register a screen uses is useTone's choice, not this file's.
 */

export type Tone = "plain" | "quiet" | "brutal";

type Line<A extends unknown[]> = (...args: A) => string;
type Copy<A extends unknown[] = []> = { plain: Line<A>; quiet?: Line<A>; brutal?: Line<A> };

const pick = <A extends unknown[]>(c: Copy<A>) => c;

export const VOICE = {

  /** Today's title, by the hour, with your first name when the app has one. */
  greeting: pick<[hour: number, name: string]>({
    plain: (hour, name) => {
      const part = hour < 5 ? "Up late" : hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
      return name ? `${part}, ${name}` : part;
    },
    brutal: (hour, name) => {
      const who = name ? `, ${name}` : "";
      if (hour < 6) return `still up${who}?`;
      if (hour < 12) return `you're awake${who}`;
      if (hour < 17) return `sup${who}`;
      return `long day${who}?`;
    },
  }),



  /** Heading on the skip wallet. */
  walletTitle: pick({
    plain: () => "Skip budget",
    quiet: () => "Classes to spare",
    brutal: () => "bunk wallet",
  }),

  /** Shown alone when the balance is zero - there is no number to lead with. */
  walletBroke: pick({
    plain: () => "No classes to spare",
    brutal: () => "broke. attend everything.",
  }),

  /**
   * The unit beside the balance, with no number in it. The count is
   * rendered separately so it can animate, so a sentence carrying its own
   * copy of the number would print it twice.
   */
  walletUnit: pick<[n: number]>({
    plain: (n) => `class${n === 1 ? "" : "es"} to spare`,
    brutal: (n) => `free skip${n === 1 ? "" : "s"} in the bank`,
  }),

  /** `n` is the number of classes already missed. */
  walletSpent: pick<[n: number]>({
    plain: (n) => `${n} already missed`,
    brutal: (n) => `${n} already burned`,
  }),

  /** Heading over the subjects that are below their minimum. */
  walletDebt: pick({
    plain: () => "Overdrawn",
    quiet: () => "Under the bar",
    brutal: () => "in debt",
  }),


  /** Shown when nothing has been marked yet. */
  walletEmpty: pick({
    plain: () => "Mark some classes to see what you can spare.",
    brutal: () => "no data. no budget. mark something.",
  }),

  /** Label above the countdown to the next thing that carries marks. */
  examLabel: pick({
    plain: () => "Next for marks",
    brutal: () => "incoming",
  }),






  // ---- wrapped ----

  wrappedTitle: pick({
    plain: () => "Semester Wrapped",
    brutal: () => "the receipts",
  }),

  wrappedIntro: pick({
    plain: () => "Here's your semester so far.",
    quiet: () => "Your semester so far.",
    brutal: () => "everything you did. and didn't.",
  }),

  /** `h` hours sat in a classroom. */
  wrappedHours: pick<[h: number]>({
    plain: () => "hours in a classroom",
    brutal: (h) => (h >= 100 ? "hours you're not getting back" : "hours of your life, gone"),
  }),

  wrappedAttended: pick({
    plain: () => "classes attended",
    brutal: () => "times you showed up",
  }),

  wrappedMissed: pick({
    plain: () => "classes missed",
    brutal: () => "times you didn't",
  }),

  wrappedBest: pick({
    plain: () => "Your best subject",
    brutal: () => "the one you actually turn up for",
  }),

  wrappedWorst: pick({
    plain: () => "Your worst",
    brutal: () => "the one you avoid",
  }),

  /** `n` consecutive marked days with no absence. */
  wrappedStreak: pick<[n: number]>({
    plain: () => "day clean streak",
    brutal: (n) => (n >= 10 ? "days straight. who are you?" : "days straight, then you cracked"),
  }),

  /** `d` day order, `n` classes missed on it. */
  wrappedWorstDay: pick<[d: number, n: number]>({
    plain: (d) => `Day ${d} is your weak spot`,
    brutal: (d) => `day ${d} never stood a chance`,
  }),

  wrappedNoAbsence: pick({
    plain: () => "You haven't missed a single class.",
    quiet: () => "No classes missed.",
    brutal: () => "zero absences. suspicious, but respect.",
  }),

  wrappedEmpty: pick({
    plain: () => "Mark some classes and come back - there's nothing to wrap yet.",
    quiet: () => "Nothing to wrap yet. Mark some classes first.",
    brutal: () => "no data. nothing to roast. mark something.",
  }),

  wrappedBestResult: pick({
    plain: () => "Your best result",
    brutal: () => "your one good day",
  }),

  wrappedTotalMarks: pick({
    plain: () => "marks banked so far",
    brutal: () => "marks scraped together",
  }),

  wrappedShare: pick({
    plain: () => "Share",
    brutal: () => "post the receipts",
  }),

  /** Label above the "when you're back" line on a holiday. */
  holidayBack: pick({
    plain: () => "Back",
    brutal: () => "back inside",
  }),

  /** `n` classes waiting on the next working day. */
  holidayThen: pick<[n: number]>({
    plain: (n) => `${n} class${n === 1 ? "" : "es"}`,
    brutal: (n) => `${n} class${n === 1 ? "" : "es"} waiting`,
  }),



  // ---- trend ----

  /** Second half of the semester attended more than the first. */
  trendImproving: pick({
    plain: () => "You're attending more than you were",
    quiet: () => "Attending more than before",
    brutal: () => "you're pulling it back. weird.",
  }),

  /** Attendance rate has fallen between the halves. */
  trendDeclining: pick({
    plain: () => "You're attending less than you were",
    quiet: () => "Attending less than before",
    brutal: () => "you're sliding. visibly.",
  }),

  trendSteady: pick({
    plain: () => "Holding steady",
    quiet: () => "Steady",
    brutal: () => "same as ever. consistent, at least.",
  }),

  // ---- the knife edge ----




  survivalTitle: pick({
    plain: () => "Days you can skip",
    brutal: () => "days you can vanish",
  }),




  noClassesToday: pick({
    plain: () => "No classes today - enjoy the break.",
    quiet: () => "No classes today.",
    brutal: () => "no classes. go touch grass.",
  }),




  deadlinesEmptyTitle: pick({
    plain: () => "Nothing due",
    brutal: () => "nothing due. suspicious.",
  }),


  // ---- attendance ----

  noClassesMarked: pick({
    plain: () => "No classes marked yet",
    brutal: () => "no record. convenient.",
  }),

  heatmapEmptyTitle: pick({
    plain: () => "Your semester map starts here",
    quiet: () => "No days marked yet",
    brutal: () => "an empty grid. tragic.",
  }),


  // ---- marks ----


  // ---- empty states that ask for setup ----



  // ---- page titles ----






  // ---- first contact ----
  // The sign-in screen is where a new user meets the app, so it is the
  // worst possible place to break character.

  signInTagline: pick({
    plain: () => "Sign in to sync your semester",
    brutal: () => "sign in and face the numbers",
  }),
  signUpTagline: pick({
    plain: () => "Create your account",
    brutal: () => "new here? bold of you",
  }),

  onboardingBlurb: pick({
    plain: () =>
      "Attendance, marks, SGPA and your day-order timetable - on every device you sign in to.",
    brutal: () =>
      "attendance, marks and the day order, on every device you sign in to. no escape.",
  }),

  // ---- absences ----

  absentLogBlurb: pick({
    plain: () => "Every period you miss will show up here.",
    brutal: () => "every period you skipped, itemised.",
  }),
  absentEmptyTitle: pick({ plain: () => "Clean sheet", quiet: () => "No absences" }),

  // ---- survival schedule ----








  // ---- sync health ----


  // ---- calendar ----


  // ---- history ----

  historyEmptyTitle: pick({
    plain: () => "No past semesters yet",
    brutal: () => "no history. spotless record, technically.",
  }),
} as const;

/** Resolve one line for a tone. */
export function say<A extends unknown[]>(copy: Copy<A>, tone: Tone, ...args: A): string {
  return (copy[tone] ?? copy.plain)(...args);
}
