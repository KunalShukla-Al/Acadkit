/**
 * The app's functional copy: states, instructions, confirmations and titles. Each says exactly
 * what happened or what to do, in plain English, the same in every theme and voice. A
 * translation would be a second catalog with these keys; personality lines stay in voice.ts.
 */

const plural = (n: number, one: string, many = `${one}s`) => (n === 1 ? one : many);

export const COPY = {
  // ---- Today and the timetable ----

  /** `until` is a preformatted duration like "1h 20m". */
  startsIn: (until: string) => `starts in ${until}`,
  /** `left` is a preformatted duration like "22 min". */
  minutesLeft: (left: string) => `${left} left`,
  timetableEmptyBody: () => "Add the classes on this day order. Marking attendance needs them.",

  // ---- Attendance ----

  /** Under the attendance ring. `held` is classes conducted. */
  attendedOf: (attended: number, held: number) => `${attended} of ${held} attended`,
  onTheEdge: () => "One absence from the bar",
  /** `when` is a formatted date: the last day this subject can be missed. */
  skipBy: (when: string) => `Last day to skip: ${when}`,
  /** `n` is classes needed to climb back to the subject's minimum. */
  walletOwed: (n: number) => `Attend ${n} in a row to get back`,
  /** `n` days, `c` classes selected. */
  forecastSelected: (n: number, c: number) => `Skipping ${n} ${plural(n, "day")} · ${c} ${plural(c, "class", "classes")}`,
  forecastBelow: () => "That puts you under the attendance bar.",
  /** `n` free days just disappeared from the plan. */
  freeDaySpent: (n: number) => (n === 1 ? "That uses a free day" : `That uses ${n} free days`),
  /** `n` free days remain after the loss. */
  freeDayLeft: (n: number) => (n === 0 ? "No skippable days left." : `${n} skippable ${plural(n, "day")} left.`),
  planIntro: (free: number, total: number) => `${free} of the next ${total} class days can be missed without dropping a subject.`,
  planDeadline: (date: string) => `From ${date}, every class counts.`,
  planNoDeadline: () => "No class is compulsory yet.",
  planLost: (n: number) => `${n} ${plural(n, "subject")} can no longer reach the attendance bar.`,
  dayFree: () => "Free",
  dayRequired: (n: number) => `${n} required`,
  heatmapEmptyBody: () => "Every day you mark paints this grid green, amber or red.",
  absentEmptyBody: () => "Classes you miss show here.",

  // ---- Marks and exams ----

  examToday: () => "It's today.",
  /** The subject has nothing recorded yet, so there's no pace to aim from. */
  examNoPace: () => "No marks in this subject yet.",
  noInternals: () => "No internals yet",
  insightsNeedMarks: () => "Add marks to see projected grades",
  realisedTitle: () => "SGPA if you hit every target",
  historyEmptyBody: () => "Archive a semester when it ends. Its SGPA goes into your CGPA.",
  semesterArchived: () => "Semester archived.",
  semesterCleared: () => "Cleared for the new semester.",

  // ---- Portal sync ----

  syncStale: (days: number) => `Portal data is ${days} ${plural(days, "day")} old. Sync from the portal to update it.`,
  syncNever: () => "Not synced from the portal yet. These are the classes you marked.",

  // ---- Calendar ----

  holidayDeclared: () => "Holiday added. Later day orders move forward a day.",
  holidayRemoved: () => "Holiday removed. Day orders are back as they were.",
  holidayPromptTitle: () => "Name this holiday",
  classDayAdded: (dayOrder: number) => `Class day added. It follows Day Order ${dayOrder}.`,
  classDayRemoved: () => "Class day removed.",

  // ---- Account ----

  signInAction: () => "Sign in",
  signUpAction: () => "Create account",
  signInSwap: () => "New here? Create an account",
  signUpSwap: () => "I already have an account",
  staysSignedIn: () => "This device stays signed in.",
  onboardingAction: () => "Set up my semester",
  onboardingDone: () => "You're set up. Your subjects are ready to edit.",

  // ---- Page titles ----

  titleAttendance: () => "Attendance",
  titleMarks: () => "Marks",
  titleTimetable: () => "Timetable",
  titleCalendar: () => "Calendar",
  titleAbsences: () => "Absent log",
  titleHistory: () => "Semester history",
} as const;
