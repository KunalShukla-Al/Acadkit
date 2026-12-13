/**
 * Money's pushes. Texts and emails from ICICI that Money couldn't read: the Mac keeps them and
 * writes only when each arrived, to <pin>/money-unread.json (scripts/money.mjs); one push each,
 * within a day of arriving, saying when and never what. And on Sunday morning, a reminder to save
 * the week's statement, which fills in what texts and emails missed. No Deno or npm imports, so
 * Vitest can load it.
 */

export interface UnreadFile {
  version?: number;
  at?: string[];
}

/** "14:05", or "Sun 14:05" when it came on another day. */
function arrived(at: string, now: number): string {
  const ist = (ms: number) => new Date(ms).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const time = new Date(at).toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" });
  if (ist(Date.parse(at)) === ist(now)) return time;
  return `${new Date(at).toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata", weekday: "short" })} ${time}`;
}

export function unreadMessages(pin: string, file: UnreadFile | null, now: number) {
  return (file?.at ?? [])
    .filter((at) => !Number.isNaN(Date.parse(at)) && now - Date.parse(at) < 86_400_000)
    .map((at) => ({
      device_id: pin,
      kind: "money_unread",
      ref: `money_unread|${at}`,
      title: "A message from ICICI wasn't read",
      body: `It came at ${arrived(at, now)}, so no payment was logged from it. It's kept on your Mac.`,
      url: "/",
    }));
}

/** Sunday from 09:00 IST, once, while Money has entries: save the week's statement to Downloads on the Mac. */
export function statementReminder(pin: string, date: string, weekday: number, hour: number, inUse: boolean) {
  if (!inUse || weekday !== 0 || hour < 9 || hour >= 12) return [];
  return [
    {
      device_id: pin,
      kind: "money_statement",
      ref: `money_statement|${date}`,
      title: "This week's statement",
      body: "Download it in iMobile and save it to Downloads on the Mac. Money adds what texts and emails missed.",
      url: "/money",
    },
  ];
}
