// Supabase Edge Function: send-reminders
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
import { dispatchConfig, dispatchDeliver, needsDueCount, shouldDispatch } from "./dispatch.ts";
import { jobsFor, notYetSent, parseMode } from "./jobq.ts";
import { cardSpends, LEDGER_COLUMNS, ledgerSince, paceNudge, proposedPayments, statementReminder, unreadMessages, weekSummary, type Ledger, type Proposed } from "./money.ts";
import { readGoals } from "./money-core.generated.js";
import { portalMessages } from "./portal.ts";
import { vapidFor, vapidKeys } from "./vapid.ts";
import {
  addDays,
  advise,
  classMessage,
  dayMessage,
  effectiveMap,
  short,
  standing,
  underMessage,
  unmarked,
  type AttendanceData,
  type CollegeDays,
  type DeclaredDay,
} from "./classes.ts";

const DEFAULT_START = "2026-07-21";
const DEFAULT_END = "2026-11-18";

// --- IST clock (the app is single-region: SRM KTR) ---
function istNow() {
  const now = new Date();
  const ist = new Date(now.getTime() + (330 + now.getTimezoneOffset()) * 60_000);
  const date = `${ist.getFullYear()}-${String(ist.getMonth() + 1).padStart(2, "0")}-${String(ist.getDate()).padStart(2, "0")}`;
  return { ist, date, minutes: ist.getHours() * 60 + ist.getMinutes() };
}
const toMin = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};

/** Titles that mean the end-sem, as labelMatchKey leaves them (see EXTERNAL_ALIASES in packages/core/src/plan.ts). */
const END_SEM_TITLES = new Set([
  "endsem", "endsems", "endsemester", "endsemexam", "endsemesterexam", "endsemesterexamination",
  "finalexam", "final", "semexam", "semesterexam", "external", "theoryexam", "text", "ext", "theoryext", "theoryexternal",
]);

interface Msg {
  device_id: string;
  kind: string;
  ref: string;
  title: string;
  body: string;
  url: string;
}

/** Compare the cron's secret in constant time: both sides hashed to 32 bytes, every byte looked at. */
async function sameSecret(given: string | null, expected: string | undefined): Promise<boolean> {
  if (!given || !expected) return false;
  const [a, b] = await Promise.all(
    [given, expected].map(async (s) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))))
  );
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

Deno.serve(async (req) => {
  if (!(await sameSecret(req.headers.get("x-cron-secret"), Deno.env.get("CRON_SECRET")))) {
    return new Response("forbidden", { status: 403 });
  }
  // How long a run takes, in the log and in the reply pg_net keeps (net._http_response):
  // the cron waits 20 s for it (migration 048).
  const started = Date.now();

  // The original pair stays the default, and setting it here still fails
  // the run early if it's missing. Each push names its own pair (vapidFor):
  // subscriptions moved to the new key are signed with the V2 secrets.
  const vapid = vapidKeys((name) => Deno.env.get(name));
  webpush.setVapidDetails(vapid.subject, vapid.original.publicKey, vapid.original.privateKey);

  const sb = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );

  const { ist, date, minutes } = istNow();
  const msgs: Msg[] = [];

  // Only the devices that actually subscribed. "*" carries vapid_public
  // (migration 041), and still works on a database without it.
  const { data: subs } = await sb.from("push_subscriptions").select("*");
  const deviceIds: string[] = [...new Set((subs ?? []).map((s) => s.device_id as string))];
  if (deviceIds.length === 0) return new Response(JSON.stringify({ sent: 0, ms: Date.now() - started }));

  for (const pin of deviceIds) {
    const [{ data: settings }, { data: subjects }, { data: timetable }, { data: attendance }, { data: deadlines }, { data: snapshots }, { data: portal }, { data: college }] =
      await Promise.all([
        sb.from("settings").select("declared_holidays,sem_start,sem_end").eq("device_id", pin).maybeSingle(),
        sb.from("subjects").select("id,name,code,short_name,medical_leave").eq("device_id", pin),
        sb.from("timetable_slots").select("*").eq("device_id", pin),
        sb.from("attendance").select("subject_id,date,start_time,status").eq("device_id", pin),
        sb.from("deadlines").select("id,title,type,subject_id,due_date,status").eq("device_id", pin),
        sb.from("portal_snapshots").select("subject_code,conducted,absent,as_of,synced_at").eq("device_id", pin),
        // Its own query: a database without migration 075 fails only this one.
        sb.from("settings").select("portal_check").eq("device_id", pin).maybeSingle(),
        // Likewise for migration 076.
        sb.from("settings").select("calendar").eq("device_id", pin).maybeSingle(),
      ]);
    const portalCheck = String(portal?.portal_check ?? "off");

    const subjName = new Map((subjects ?? []).map((s) => [s.id, s.name]));

    /** What a deadline is called, matching deadlineLabel in src/lib/deadlines.ts. */
    const DEADLINE_TYPE_LABEL: Record<string, string> = {
      assignment: "Assignment",
      exam: "Exam",
      lab: "Lab",
      other: "Other",
    };
    const subjShort = new Map(
      (subjects ?? []).map((s) => [s.id, (s.short_name as string | null)?.trim() || null])
    );
    /**
     * "Data Structures & Algorithms lab due", or just "Lab due" when the
     * deadline was never assigned a subject - naming the type twice
     * ("Lab lab due") is the trap here.
     */
    const deadlineHeadline = (d: { type: string; subject_id: string | null }) => {
      const type = DEADLINE_TYPE_LABEL[d.type] ?? "Deadline";
      const name = (subjName.get(d.subject_id ?? "") as string | undefined)?.trim();
      if (!name) return `${type} due`;
      const label = subjShort.get(d.subject_id ?? "") || name;
      return `${label} ${type.toLowerCase()} due`;
    };

    /** The bar each subject is held to, matching minAttendanceFor in packages/core/src/attendance.ts: 65% where medical leave is granted, else 75%. */
    const barById = new Map<string, number>(
      (subjects ?? []).map((s) => [s.id as string, s.medical_leave ? 65 : 75])
    );
    const declared = (settings?.declared_holidays ?? []) as DeclaredDay[];
    // Per device, exactly as the app reads it. The window has to be read
    // before anything asks whether today is inside it.
    const semStart = (settings?.sem_start as string | null) || DEFAULT_START;
    const semEnd = (settings?.sem_end as string | null) || DEFAULT_END;
    const inSemester = date >= semStart && date <= semEnd;
    const eff = inSemester ? effectiveMap(declared, semStart, semEnd, college?.calendar as CollegeDays | null) : {};
    const dayOrder: number | undefined = eff[date];
    const todaySlots = (timetable ?? [])
      .filter((s) => s.day_order === dayOrder)
      .sort((a, b) => a.start_time.localeCompare(b.start_time));

    /** "OS", as the app's chips name it. */
    const labelOf = (id: string) => {
      const s = (subjects ?? []).find((x) => x.id === id);
      return s ? short(s) : "A subject";
    };
    /**
     * What a subject's attendance is read from: its marks, on top of the portal's count when synced.
     * With the portal check on, my own marks alone, as the app shows them.
     */
    const baselines = portalCheck === "on" ? [] : (snapshots ?? []);
    const snapByCode = new Map(baselines.map((s) => [String(s.subject_code).trim().toUpperCase(), s]));
    const dataFor = (id: string): AttendanceData => {
      const code = ((subjects ?? []).find((x) => x.id === id)?.code as string | null)?.trim().toUpperCase();
      const snap = code ? snapByCode.get(code) : undefined;
      return {
        slots: timetable ?? [],
        marks: attendance ?? [],
        snapshot: snap
          ? { conducted: Number(snap.conducted), absent: Number(snap.absent), as_of: snap.as_of, synced_at: snap.synced_at }
          : undefined,
        eff,
        semStart,
        semEnd,
      };
    };

    // 1) Before each class, 15–20 min ahead so there's time to leave: can it be skipped?
    //    The cron runs every 10 min; the window is wider so a late run still sends it, once.
    for (const slot of todaySlots) {
      const start = slot.start_time.slice(0, 5);
      const lead = toMin(start) - minutes;
      if (lead <= 5 || lead > 20) continue;
      const bar = barById.get(slot.subject_id) ?? 75;
      const adv = advise(standing(slot.subject_id, dataFor(slot.subject_id), date, start), bar);
      msgs.push({
        device_id: pin,
        kind: "class",
        ref: `${slot.id}|${date}`,
        ...classMessage(labelOf(slot.subject_id), slot, dayOrder!, adv, bar),
        url: "/attendance",
      });
    }

    // 2) Evening nudge to mark today's attendance (18:00–18:59)
    if (dayOrder && todaySlots.length && ist.getHours() === 18) {
      const left = unmarked(todaySlots, attendance ?? [], date);
      if (left > 0) {
        msgs.push({
          device_id: pin,
          kind: "mark",
          ref: `mark|${date}`,
          title: "Did you miss anything today?",
          body: `Unmarked from today: ${left} of ${todaySlots.length}. Anything left unmarked counts as attended, so mark what you missed.`,
          url: "/attendance",
        });
      }
    }

    // 3) Deadlines due within 24h (morning sweep at 08:00)
    if (ist.getHours() === 8) {
      const now = Date.now();
      for (const d of deadlines ?? []) {
        if (d.status !== "pending") continue;
        // End-sem papers aren't deadlines (isEndSemDeadline in
        // src/lib/deadlines.ts, kept in step by hand): named like one,
        // or an exam after the last teaching day.
        const key = String(d.title ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
        const istDay = new Date(new Date(d.due_date).getTime() + 330 * 60_000).toISOString().slice(0, 10);
        if (END_SEM_TITLES.has(key) || (d.type === "exam" && istDay > semEnd)) continue;
        const due = new Date(d.due_date).getTime();
        const hrs = (due - now) / 3_600_000;
        if (hrs > 0 && hrs <= 24) {
          msgs.push({
            device_id: pin,
            kind: "deadline",
            ref: `${d.id}|${date}`,
            title: deadlineHeadline(d),
            // "within 24 hours" is the window that selected this row, not
            // news. The hour is the part you act on.
            body: hrs <= 12 ? "Due today." : "Due tomorrow.",
            url: "/deadlines",
          });
        }
      }
    }

    // 4) Each subject under its own bar, before classes (07:00): how far, and the day attending
    //    every class brings it back. A subject on medical leave at 70% is not under its 65.
    if (ist.getHours() === 7 && inSemester) {
      for (const subject of subjects ?? []) {
        const bar = barById.get(subject.id) ?? 75;
        const st = standing(subject.id, dataFor(subject.id), date, "00:00");
        const adv = advise(st, bar);
        if (st.held < 4 || !adv.under) continue;
        msgs.push({
          device_id: pin,
          kind: "low_attendance",
          ref: `low|${subject.id}|${date}`,
          ...underMessage(labelOf(subject.id), adv, bar),
          url: "/attendance",
        });
      }
    }

    // 5) The Mac has gone quiet (once/day at 20:00).
    if (ist.getHours() === 20) {
      const { data: hb } = await sb.storage.from("study-files").download(`${pin}/heartbeat.json`);
      let at: number | undefined;
      try {
        at = hb ? (JSON.parse(await hb.text()) as { at?: number }).at : undefined;
      } catch {
        at = undefined;
      }
      if (typeof at === "number" && Date.now() - at > 24 * 60 * 60_000) {
        const days = Math.floor((Date.now() - at) / (24 * 60 * 60_000));
        msgs.push({
          device_id: pin,
          kind: "mac_quiet",
          ref: `mac|${date}`,
          title: "Your Mac hasn't synced in a day",
          body: `It last checked in ${days === 1 ? "a day" : `${days} days`} ago. Open it so your files, deletes and uploads catch up.`,
          url: "/study",
        });
      }
    }

    // 6) What the Mac's night shift did (scripts/night-shift.mjs), once, at 07:00. A night it
    // skipped (on battery, asleep) or with nothing to do says nothing.
    if (ist.getHours() === 7) {
      const { data: file } = await sb.storage.from("study-files").download(`${pin}/night-shift.json`);
      let night: { night?: string; said?: string; failed?: string[] } | null;
      try {
        night = file ? JSON.parse(await file.text()) : null;
      } catch {
        night = null;
      }
      const failed = night?.failed?.length ? `${night.failed.join(" and ")} failed; the sync log says why.` : "";
      if (night?.night === addDays(date, -1) && (night.said || failed)) {
        msgs.push({
          device_id: pin,
          kind: "night_shift",
          ref: `night|${night.night}`,
          title: "Overnight on your Mac",
          body: [night.said, failed].filter(Boolean).join(" "),
          url: "/",
        });
      }
    }

    // 7) The day's plan, every class day before the first class (07:00): the day order, and
    //    which of today's subjects can spare all of today's classes.
    if (ist.getHours() === 7 && dayOrder && todaySlots.length) {
      const ids = [...new Set(todaySlots.map((s) => s.subject_id))];
      const plan = ids.map((id) => {
        const mine = todaySlots.filter((s) => s.subject_id === id);
        const adv = advise(standing(id, dataFor(id), date, mine[0].start_time.slice(0, 5)), barById.get(id) ?? 75);
        return { label: labelOf(id), skippable: adv.spare >= mine.length };
      });
      msgs.push({
        device_id: pin,
        kind: "verdict",
        ref: `verdict|${date}`,
        ...dayMessage(dayOrder, todaySlots[0].start_time, todaySlots.length, plan),
        url: "/attendance",
      });
    }

    // 8) A text from ICICI that Money couldn't read, on the first run after the Mac says so (money.ts).
    const { data: unread } = await sb.storage.from("study-files").download(`${pin}/money-unread.json`);
    try {
      msgs.push(...unreadMessages(pin, unread ? JSON.parse(await unread.text()) : null, Date.now()));
    } catch {
      // cut short mid-upload: the next run reads it whole
    }
    // ...and one the Mac's model read instead, waiting in Money to be confirmed.
    const { data: proposed } = await sb.from("suggestions").select("key, created_at, payload").eq("device_id", pin).eq("kind", "payment").eq("status", "pending");
    msgs.push(...proposedPayments(pin, (proposed ?? []) as Proposed[], Date.now()));

    // 9) The portal check's alerts (scripts/portal-check.mjs), once each, and at 20:00 a word if it
    //    has stopped, unless the Mac's own quiet push already said so.
    if (portalCheck !== "off") {
      const { data: file } = await sb.storage.from("study-files").download(`${pin}/portal-check.json`);
      let report = null;
      try {
        report = file ? JSON.parse(await file.text()) : null;
      } catch {
        // cut short mid-upload: the next run reads it whole
      }
      const said = portalMessages(pin, report, { now: Date.now(), mode: portalCheck, hour: ist.getHours(), date });
      msgs.push(...said.filter((m) => m.kind !== "portal_quiet" || !msgs.some((x) => x.device_id === pin && x.kind === "mac_quiet")));
    }

    // 10) Sunday morning: save the week's statement, while Money is in use (money.ts).
    if (ist.getDay() === 0) {
      const { count } = await sb.from("money_entries").select("id", { count: "exact", head: true }).eq("device_id", pin);
      msgs.push(...statementReminder(pin, date, ist.getDay(), ist.getHours(), (count ?? 0) > 0));
    }

    // 11) Today's spend past its pace (with a budget), and Sunday evening's week (money.ts).
    const sundayEvening = ist.getDay() === 0 && ist.getHours() >= 20;
    const { data: money } = await sb.from("money_settings").select("budget_paise, card_in_use, goals").eq("device_id", pin).maybeSingle();
    const budget = money?.budget_paise ?? null;
    const cardInUse = money?.card_in_use ?? false;
    const goals = readGoals(money?.goals);
    if (budget !== null || sundayEvening) {
      const [entries, rules, upcoming] = await Promise.all([
        sb.from("money_entries").select(LEDGER_COLUMNS).eq("device_id", pin).gte("date", ledgerSince(date)),
        sb.from("money_rules").select("party_key, category, monthly, person").eq("device_id", pin),
        sb.from("money_upcoming").select("due, amount_paise, party").eq("device_id", pin),
      ]);
      if (!entries.error && !rules.error && !upcoming.error) {
        const ledger = { entries: entries.data, rules: rules.data, upcoming: upcoming.data, budget, cardInUse, goals } as Ledger;
        msgs.push(...paceNudge(pin, date, ledger), ...weekSummary(pin, date, ist.getDay(), ist.getHours(), ledger));
      }
    }

    // 12) A credit card spend while the card is set as not in use (money.ts).
    if (!cardInUse) {
      const { data: spends } = await sb
        .from("money_entries")
        .select("id, amount_paise, logged_at")
        .eq("device_id", pin)
        .eq("account", "credit")
        .eq("direction", "out")
        .gte("logged_at", new Date(Date.now() - 86_400_000).toISOString());
      msgs.push(...cardSpends(pin, spends ?? [], cardInUse, Date.now()));
    }
  }

  // Who delivers: this function (off, shadow) or jobq (on). See jobq.ts.
  const mode = parseMode(Deno.env.get("REMINDERS_VIA_JOBQ"));

  // Start jobq's Deliver workflow now, rather than leave the work to
  // GitHub's schedule, which starts late or not at all (dispatch.ts).
  // Whatever happens here is logged and reported, never thrown: it doesn't
  // change what was sent or queued, or the status of the answer.
  const dispatchCfg = dispatchConfig((name) => Deno.env.get(name));
  async function startDeliver(enqueued: number): Promise<{ dispatched: boolean; dispatch_error?: string }> {
    try {
      let due = 0;
      if (dispatchCfg && needsDueCount(mode, enqueued)) {
        const { data, error } = await sb.rpc("jobq_due");
        if (error) {
          console.error("send-reminders: jobq_due failed", error);
          return { dispatched: false, dispatch_error: `jobq_due: ${error.message}` };
        }
        due = Number(data ?? 0);
      }
      if (!shouldDispatch(mode, enqueued, due)) return { dispatched: false };
      if (!dispatchCfg) {
        console.log("send-reminders: GITHUB_DISPATCH_TOKEN isn't set, so Deliver waits for its schedule");
        return { dispatched: false };
      }
      const result = await dispatchDeliver(dispatchCfg);
      if (!result.dispatched) {
        console.error("send-reminders: starting Deliver failed:", result.error);
        return { dispatched: false, dispatch_error: result.error };
      }
      return { dispatched: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : "starting Deliver failed";
      console.error("send-reminders: starting Deliver failed:", err);
      return { dispatched: false, dispatch_error: message };
    }
  }

  // jobq delivers. Queue what hasn't been sent and stop: jobq pushes, and
  // writes sent_notifications only once a push is delivered.
  if (mode === "on") {
    let fresh = msgs;
    if (msgs.length) {
      // One query per 50 candidates; notYetSent picks the exact matches.
      // Not one for all of them: the filter goes in the URL, which has a
      // length limit, and PostgREST cuts a result at max-rows (1000)
      // without an error, which would read as "not sent" and send again.
      const done: Array<{ device_id: string; kind: string; ref: string }> = [];
      for (let i = 0; i < msgs.length; i += 50) {
        const batch = msgs.slice(i, i + 50);
        const { data, error } = await sb
          .from("sent_notifications")
          .select("device_id,kind,ref")
          .in("device_id", [...new Set(batch.map((m) => m.device_id))])
          .in("ref", [...new Set(batch.map((m) => m.ref))]);
        if (error) {
          // Not knowing what went out, anything queued now could repeat a
          // reminder already sent. Queue nothing; the next run tries again.
          console.error("send-reminders: reading sent_notifications failed", error);
          return new Response(
            JSON.stringify({ candidates: msgs.length, sent: 0, enqueued: 0, mode, error: error.message }),
            { status: 500, headers: { "content-type": "application/json" } }
          );
        }
        done.push(...(data ?? []));
      }
      fresh = notYetSent(msgs, done);
    }

    let enqueued = 0;
    if (fresh.length) {
      const { data, error } = await sb.rpc("jobq_enqueue", { jobs: jobsFor("on", fresh) });
      if (error) {
        console.error("send-reminders: jobq_enqueue failed", error);
        return new Response(
          JSON.stringify({ candidates: msgs.length, sent: 0, enqueued: 0, mode, error: error.message }),
          { status: 500, headers: { "content-type": "application/json" } }
        );
      }
      enqueued = Number(data ?? 0);
    }

    const { dispatched, dispatch_error } = await startDeliver(enqueued);
    return new Response(
      JSON.stringify({
        candidates: msgs.length,
        sent: 0,
        already_sent: msgs.length - fresh.length,
        enqueued,
        mode,
        dispatched,
        dispatch_error,
      }),
      { headers: { "content-type": "application/json" } }
    );
  }

  // Dedupe + send
  let sent = 0;
  const subsByDevice = new Map<string, typeof subs>();
  for (const s of subs ?? []) {
    const arr = subsByDevice.get(s.device_id) ?? [];
    arr.push(s);
    subsByDevice.set(s.device_id, arr);
  }

  for (const m of msgs) {
    const { error: dupe } = await sb
      .from("sent_notifications")
      .insert({ device_id: m.device_id, kind: m.kind, ref: m.ref });
    if (dupe) continue; // unique violation → already sent

    const payload = JSON.stringify({ title: m.title, body: m.body, url: m.url, tag: m.kind });
    for (const sub of subsByDevice.get(m.device_id) ?? []) {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          payload,
          { vapidDetails: vapidFor(sub, vapid) }
        );
        sent++;
      } catch (err) {
        // 404/410 = subscription gone; clean it up
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          await sb.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
        } else {
          // A 401/403 here is usually a push signed with the wrong pair:
          // a row on the new key while the V2 secrets are unset or wrong.
          console.error("send-reminders: push failed", {
            status,
            new_key: !!vapid.v2 && sub.vapid_public === vapid.v2.publicKey,
            message: (err as { message?: string }).message,
          });
        }
      }
    }
  }

  const ms = Date.now() - started;
  if (mode === "off") {
    console.log(`send-reminders: ${sent} sent of ${msgs.length} in ${ms} ms`);
    return new Response(JSON.stringify({ candidates: msgs.length, sent, ms }), {
      headers: { "content-type": "application/json" },
    });
  }

  // Shadow: everything above already happened exactly as with jobq off.
  // Also queue a do-nothing job per candidate, to compare with
  // sent_notifications later. Whatever goes wrong here is logged and
  // reported, never thrown.
  let enqueued = 0;
  let enqueueError: string | undefined;
  try {
    if (msgs.length) {
      const { data, error } = await sb.rpc("jobq_enqueue", { jobs: jobsFor("shadow", msgs) });
      if (error) throw error;
      enqueued = Number(data ?? 0);
    }
  } catch (err) {
    // The message only: the response goes back to the cron, and a stack has no place in it.
    enqueueError = err instanceof Error ? err.message : "jobq_enqueue failed";
    console.error("send-reminders: shadow jobq_enqueue failed", err);
  }

  const { dispatched, dispatch_error } = await startDeliver(enqueued);
  return new Response(
    JSON.stringify({ candidates: msgs.length, sent, ms, enqueued, mode, enqueue_error: enqueueError, dispatched, dispatch_error }),
    { headers: { "content-type": "application/json" } }
  );
});
