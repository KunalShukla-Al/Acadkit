/**
 * The Mac's portal check (scripts/portal-check.mjs) leaves <pin>/portal-check.json: how
 * its last run went and the pushes it wants sent, for attendance and marks. This passes them on, each once (the
 * ref stays the same while its cause does), and says when the check has stopped running.
 */

interface Alert {
  ref: string;
  title: string;
  body: string;
  /** The page a tap opens: Marks for a mark, else Attendance. */
  url?: string;
}

export interface PortalReport {
  v: 1;
  /** When the run was, ISO. */
  at: string;
  outcome: string;
  alerts?: Alert[];
}

/** A report this old has nothing left worth pushing. */
const FRESH_MS = 36 * 3_600_000;
/** The check runs twice a day: a day and a bit without one means it has stopped. */
const STALE_MS = 26 * 3_600_000;

/**
 * The pushes for a report. `mode` is Settings' portal_check; `quietAt` is the hour (IST)
 * to say the check has stopped, at most once a day.
 */
export function portalMessages(
  pin: string,
  report: PortalReport | null,
  { now, mode, hour, date, quietAt = 20 }: { now: number; mode: string; hour: number; date: string; quietAt?: number }
) {
  if (mode !== "shadow" && mode !== "on") return [];
  const at = report ? Date.parse(report.at) : NaN;
  const msgs = [];
  if (!Number.isNaN(at) && now - at < FRESH_MS) {
    for (const a of report?.alerts ?? []) {
      msgs.push({ device_id: pin, kind: "portal", ref: a.ref, title: a.title, body: a.body, url: a.url ?? "/attendance" });
    }
  }
  if (hour === quietAt && (Number.isNaN(at) || now - at > STALE_MS)) {
    msgs.push({
      device_id: pin,
      kind: "portal_quiet",
      ref: `portal_quiet|${date}`,
      title: "The portal check hasn't run",
      body: Number.isNaN(at)
        ? "It's on in Settings, but the Mac hasn't checked yet. Run npm run mac:install on the Mac."
        : "Nothing from the Mac for over a day. Open the Mac so it can check your attendance and marks against the portal.",
      url: "/attendance",
    });
  }
  return msgs;
}
