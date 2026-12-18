import { isNonGraded } from "@acadkit/core/grades";
import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowDownToLine,
  Bell,
  CalendarRange,
  CheckCheck,
  ChevronRight,
  ClipboardPaste,
  CloudDownload,
  Database,
  Globe,
  HeartPulse,
  Library,
  LockKeyhole,
  LogOut,
  Monitor,
  Moon,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sun,
  Target,
  Vibrate,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Disclosure } from "@/components/ui/disclosure";
import { Stepper } from "@/components/ui/stepper";
import { Dot, Glyph } from "@/components/ui/misc";
import { Switch } from "@/components/ui/switch";
import { SubjectSheet } from "@/components/sheets/subject-sheet";
import { PortalPasteSheet } from "@/components/sheets/portal-paste-sheet";
import { AssistantCard } from "@/components/settings/assistant";
import { DataActions } from "@/components/settings/data-actions";
import { ThemePicker } from "@/components/settings/theme-picker";
import { usePush } from "@/hooks/usePush";
import { useSession } from "@/hooks/useSession";
import { useResetOn } from "@/hooks/useResetOn";
import { usePendingAutoMarks } from "@/hooks/useAutoMark";
import { useToday } from "@/hooks/useToday";
import { useOfflinePins } from "@/hooks/useOfflinePins";
import { useStudyManifest } from "@/hooks/useStudyManifest";
import { OfflineSheet } from "@/components/study/offline-meter";
import { offlineSummary } from "@/lib/offlinePins";
import {
  useAttendance,
  useAutoMark,
  useClearAutoMarks,
  useSettings,
  useSubjects,
  useUpdateSettings,
  useUpdateSubject,
} from "@/hooks/useData";
import { updateSettings as apiUpdateSettings } from "@/api/settings";
import { signOut } from "@/lib/auth";
import { authenticator } from "@/lib/secondFactor";
import { TwoStep } from "@/components/settings/two-step";
import { describePending } from "@/lib/autoMark";
import { COMMIT, notesFor, VERSION } from "@/lib/release";
import { formatSize } from "@/lib/studyFiles";
import { useSyncHealth } from "@/hooks/useSyncHealth";
import { parseTomorrow, savedTomorrow, TOMORROW_EVENT, tomorrowLine } from "@/lib/tomorrow";
import type { ThemeName } from "@/lib/themes";
import { cn } from "@/lib/utils";
import { canTap } from "@/lib/haptics";
import { semesterWindow } from "@acadkit/core/calendar";
import { relativeDay, formatDate } from "@acadkit/core/dates";
import { useAppStore, type ColorMode } from "@/store/app";
import type { PortalCheckMode, Subject } from "@acadkit/core/types";

const SPRING = { type: "spring", stiffness: 380, damping: 32 } as const;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="px-1 eyebrow text-muted">{title}</h2>
      {children}
    </section>
  );
}

/** A section's settings, one row each, in one card. */
function Group({ children }: { children: ReactNode }) {
  return <div className="card divide-y overflow-hidden p-0">{children}</div>;
}

/** One setting: its icon, its name (and a short hint where the choice isn't obvious), and its control on the right. */
function Row({ icon, label, hint, children }: { icon: LucideIcon; label: string; hint?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex items-center gap-3 px-4 py-3.5">
      <Glyph icon={icon} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold">{label}</p>
        {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

/** Who's signed in: an initial, the name edited in place (it's on the marks card you share), and the email. */
function ProfileCard() {
  const pin = useAppStore((s) => s.pin)!;
  const localName = useAppStore((s) => s.name);
  const setName = useAppStore((s) => s.setName);
  const { data: settings } = useSettings();
  const { session } = useSession();
  const email = session?.user?.email ?? "";
  const stored = settings?.name ?? localName;
  const [input, setInput] = useState(stored);

  // Adopt the cloud name once it loads, unless the user already typed.
  useResetOn(settings?.name || null, (name) => {
    if (input === "") setInput(name);
  });

  const dirty = input.trim() !== (stored ?? "");
  const initial = (input.trim() || email || "?").charAt(0).toUpperCase();

  function save() {
    const name = input.trim();
    setName(name);
    // Best-effort cloud copy so the name follows the account.
    void apiUpdateSettings(pin, { name }).catch(() => {});
    toast.success(name ? "Name saved" : "Name cleared");
  }

  return (
    <div className="card flex items-center gap-4 p-4">
      <span aria-hidden className="display flex h-14 w-14 shrink-0 items-center justify-center rounded-[20px] bg-brand text-2xl font-bold text-brand-ink">
        {initial}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <label className="flex min-w-0 flex-1 items-center gap-1.5">
            <input
              aria-label="Name"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && dirty && save()}
              placeholder="Your name"
              maxLength={30}
              className="display -ml-1.5 h-9 min-w-0 flex-1 rounded-lg bg-transparent px-1.5 text-xl font-bold outline-none placeholder:text-muted focus:bg-surface-2"
            />
            {!dirty && <Pencil aria-hidden className="h-3.5 w-3.5 shrink-0 text-muted" />}
          </label>
          <AnimatePresence initial={false}>
            {dirty && (
              <motion.span key="save" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }} transition={SPRING}>
                <Button size="sm" onClick={save}>
                  Save
                </Button>
              </motion.span>
            )}
          </AnimatePresence>
        </div>
        <p className="truncate text-xs text-muted">{dirty ? "On the marks card you share" : email || "—"}</p>
      </div>
    </div>
  );
}

function SignOutButton() {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="secondary"
      className="w-full"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        // The session, this device's reminders and the local cache go; the data stays on the account.
        await signOut();
        setBusy(false);
      }}
    >
      <LogOut className="h-4 w-4" /> Sign out
    </Button>
  );
}

function PortalGroup() {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const health = useSyncHealth();

  async function refresh() {
    setBusy(true);
    try {
      // refetchQueries, not invalidateQueries: invalidate returns at once, before anything arrives.
      await Promise.race([
        qc.refetchQueries({ type: "active" }),
        new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 10_000)),
      ]);
      toast.success("Up to date");
    } catch {
      toast.error("Couldn't reach the server", { description: "You're seeing the last data this device stored." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Group>
      <Row
        icon={Globe}
        label="Portal data"
        hint={
          health.state === "never" ? (
            "Not synced yet"
          ) : (
            <span className={cn(health.state === "stale" && "font-semibold text-warn-deep")}>Synced {relativeDay(health.asOf!)}</span>
          )
        }
      >
        <button
          type="button"
          onClick={refresh}
          disabled={busy}
          aria-label="Refresh from the server"
          className="flex h-10 w-10 items-center justify-center rounded-xl text-muted hover:bg-surface-2 hover:text-ink"
        >
          <RefreshCw className={cn("h-4 w-4", busy && "animate-spin")} />
        </button>
      </Row>
      <button type="button" onClick={() => setPasteOpen(true)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-surface-2/50">
        <Glyph icon={ClipboardPaste} />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold">Paste a portal page</span>
          <span className="mt-0.5 block text-xs text-muted">Brings in attendance</span>
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted" />
      </button>
      <PortalPasteSheet open={pasteOpen} onClose={() => setPasteOpen(false)} />
      <PortalCheckRow />
    </Group>
  );
}

const PORTAL_CHECK_HINT: Record<PortalCheckMode, string> = {
  off: "Your Mac can check your attendance, calendar, marks, end-sems and results against the portal.",
  shadow: "Your Mac checks your attendance, calendar, marks, end-sems and results against the portal, and tells you what differs. Nothing else changes.",
  on: "Attendance counts your own marking, with the portal's beside it. The college calendar sets your days, new marks and end-sems are added, and results replace predicted grades. What you typed is never changed.",
};

/** The Mac's portal check (scripts/portal-check.mjs): off, a shadow week that only reports, or on. */
function PortalCheckRow() {
  const { data: settings } = useSettings();
  const { mutate } = useUpdateSettings();
  const mode = settings?.portal_check ?? "off";
  return (
    <div className="flex items-start gap-3 px-4 py-3.5">
      <Glyph icon={ShieldCheck} />
      <div className="min-w-0 flex-1 space-y-2.5">
        <div>
          <p className="text-sm font-bold">Portal check</p>
          <p className="mt-0.5 text-xs text-muted">{PORTAL_CHECK_HINT[mode]}</p>
        </div>
        <Segmented<PortalCheckMode>
          layoutId="portal-check"
          size="sm"
          options={[
            { value: "off", label: "Off" },
            { value: "shadow", label: "Shadow" },
            { value: "on", label: "On" },
          ]}
          value={mode}
          onChange={(next) => mutate({ portal_check: next })}
        />
      </div>
    </div>
  );
}

function TargetSgpaRow() {
  const { data: settings } = useSettings();
  const { mutate } = useUpdateSettings();
  const stored = settings?.target_sgpa ?? 8.5;
  const [value, setValue] = useState(stored);
  useResetOn(stored, setValue);

  // One write a moment after the last step, so holding + sends one, not thirty.
  useEffect(() => {
    if (value === stored) return;
    const t = window.setTimeout(() => mutate({ target_sgpa: value }), 600);
    return () => window.clearTimeout(t);
  }, [value, stored, mutate]);

  return (
    <Row icon={Target} label="Target SGPA" hint={`Every "what you need" aims at it`}>
      <Stepper value={value} onChange={setValue} min={5} max={10} step={0.1} decimals={1} label="Target SGPA" />
    </Row>
  );
}

/** Set once a semester, so it stays folded: the row says the dates, and opens to change them. */
function SemesterRow() {
  const { data: settings } = useSettings();
  const updateSettings = useUpdateSettings();
  // The two fields, not the settings object: React Query hands back a new object on every refetch.
  const semStart = settings?.sem_start ?? null;
  const semEnd = settings?.sem_end ?? null;
  const defaults = useMemo(() => semesterWindow({ sem_start: semStart, sem_end: semEnd }), [semStart, semEnd]);
  const [start, setStart] = useState(defaults.start);
  const [end, setEnd] = useState(defaults.end);
  useResetOn(`${defaults.start} ${defaults.end}`, () => {
    setStart(defaults.start);
    setEnd(defaults.end);
  });

  const dirty = start !== defaults.start || end !== defaults.end;
  const invalid = !start || !end || start >= end;

  function save() {
    if (invalid) {
      toast.error("Start date must be before the end date");
      return;
    }
    updateSettings.mutate({ sem_start: start, sem_end: end });
    toast.success("Semester dates updated - day orders recalculated everywhere");
  }

  return (
    <Disclosure icon={<Glyph icon={CalendarRange} />} title="Semester" detail={`${formatDate(defaults.start)} to ${formatDate(defaults.end)}`}>
      <div className="space-y-3 px-4 pb-4">
        {/* iOS won't shrink a native date field below its own width, so two across overflow on a phone. */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Classes start">
            <Input type="date" value={start} onChange={(e) => setStart(e.target.value)} className="h-10" />
          </Field>
          <Field label="Semester ends">
            <Input type="date" value={end} onChange={(e) => setEnd(e.target.value)} className="h-10" />
          </Field>
        </div>
        {dirty && (
          <Button onClick={save} disabled={invalid} size="sm" className="w-full">
            Save semester dates
          </Button>
        )}
      </div>
    </Disclosure>
  );
}

function MedicalLeaveRow() {
  const { data: subjects } = useSubjects();
  const update = useUpdateSubject();
  const list = subjects ?? [];
  const on = list.length > 0 && list.every((s) => s.medical_leave);
  const some = list.filter((s) => s.medical_leave);

  function set(next: boolean) {
    for (const s of list) if (!!s.medical_leave !== next) update.mutate({ id: s.id, patch: { medical_leave: next } });
    toast.success(next ? "Medical leave on - every subject's bar is now 65%" : "Medical leave off - back to 75%");
  }

  return (
    <Row
      icon={HeartPulse}
      label="Medical leave"
      hint={
        !on && some.length > 0 ? (
          <span className="font-semibold text-warn-deep">On for {some.map((s) => s.short_name?.trim() || s.name).join(", ")} only</span>
        ) : (
          "The bar drops from 75% to 65%"
        )
      }
    >
      <Switch checked={on} onChange={set} label="Medical leave granted for this semester" />
    </Row>
  );
}

/** Unmarked past classes are always counted as attended (useAutoMark); this is what's waiting and the way back. */
function AutoMarkedRow() {
  const pending = usePendingAutoMarks();
  const autoMark = useAutoMark();
  const clearAuto = useClearAutoMarks();
  const { data: attendance } = useAttendance();
  const autoCount = (attendance ?? []).filter((a) => a.auto_marked).length;
  if (pending.length === 0 && autoCount === 0) return null;

  return (
    <div className="flex items-start gap-3 px-4 py-3.5">
      <Glyph icon={CheckCheck} />
      <div className="min-w-0 flex-1 space-y-2.5">
        <p className="text-xs text-muted">{describePending(pending)}</p>
        <div className="flex flex-wrap gap-2">
          {pending.length > 0 && (
            <Button variant="secondary" size="sm" disabled={autoMark.isPending} onClick={() => autoMark.mutate(pending)}>
              {autoMark.isPending ? "Marking…" : "Catch up now"}
            </Button>
          )}
          {autoCount > 0 && (
            <Button variant="secondary" size="sm" disabled={clearAuto.isPending} onClick={() => clearAuto.mutate()}>
              Undo {autoCount} auto-marked
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

/** The subjects' colours side by side: what the folded Subjects row holds, at a glance. */
function DotStack({ colors }: { colors: string[] }) {
  return (
    <span aria-hidden className="flex -space-x-1">
      {colors.map((c, i) => (
        <span key={i} className="h-3 w-3 rounded-full ring-2 ring-surface" style={{ backgroundColor: c }} />
      ))}
    </span>
  );
}

/** Folded to a count and their colours; open, each row edits its subject. */
function SubjectsCard() {
  const { data: subjects } = useSubjects();
  const list = subjects ?? [];
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<Subject | null>(null);
  const credits = list.reduce((sum, s) => sum + s.credits, 0);

  function edit(subject: Subject | null) {
    setEditing(subject);
    setSheetOpen(true);
  }

  return (
    <div className="card overflow-hidden p-0">
      <Disclosure
        icon={<Glyph icon={Library} />}
        title="Subjects"
        detail={`${list.length} subjects · ${credits} credits`}
        aside={<DotStack colors={list.map((s) => s.color_hex)} />}
      >
        <ul className="space-y-0.5 px-2 pb-2">
          {list.map((s, i) => (
            <motion.li key={s.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ ...SPRING, delay: i * 0.03 }}>
              <button
                type="button"
                onClick={() => edit(s)}
                className="group flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors hover:bg-surface-2/70"
              >
                <Dot color={s.color_hex} />
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">{s.name}</span>
                <span className="text-xs font-medium text-muted">
                  {s.credits === 0 ? "audit" : isNonGraded(s.code) ? `${s.credits} cr · non-graded` : `${s.credits} cr`}
                </span>
                <Pencil className="h-3.5 w-3.5 text-muted opacity-0 transition-opacity group-hover:opacity-100" />
              </button>
            </motion.li>
          ))}
          <li>
            <button
              type="button"
              onClick={() => edit(null)}
              className="mt-1 flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed py-2.5 text-sm font-semibold text-muted transition-colors hover:text-ink"
            >
              <Plus className="h-4 w-4" /> Add a subject
            </button>
          </li>
        </ul>
      </Disclosure>
      <SubjectSheet open={sheetOpen} onClose={() => setSheetOpen(false)} subject={editing} />
    </div>
  );
}

const THEME_HINTS: Record<ThemeName, string> = {
  brutalist: "Lime, loud, oversized",
  oled: "True black, no colour",
  studio: "Warm paper, one calm teal",
};

function LookGroup() {
  const themeName = useAppStore((s) => s.themeName);
  const themeMode = useAppStore((s) => s.themeMode);
  const setThemeMode = useAppStore((s) => s.setThemeMode);
  return (
    <Group>
      <div className="space-y-4 p-4">
        <div>
          <p className="text-sm font-bold">Theme</p>
          <AnimatePresence mode="wait" initial={false}>
            <motion.p
              key={themeName}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.15 }}
              className="mt-0.5 text-xs text-muted"
            >
              {THEME_HINTS[themeName]}
            </motion.p>
          </AnimatePresence>
        </div>
        <ThemePicker />
      </div>
      <div className="p-4">
        <Segmented<ColorMode>
          layoutId="theme-mode"
          options={[
            { value: "light", label: "Light", icon: Sun },
            { value: "system", label: "System", icon: Monitor },
            { value: "dark", label: "Dark", icon: Moon },
          ]}
          value={themeMode}
          onChange={setThemeMode}
        />
      </div>
    </Group>
  );
}

function RemindersRow() {
  const { supported, subscribed, busy, permission, enable, disable } = usePush();
  const hint = !supported
    ? "On an iPhone, add AcadKit to the Home Screen first"
    : permission === "denied"
      ? "Blocked in the browser's settings for this site"
      : "Classes, deadlines and low attendance";
  return (
    <Row icon={Bell} label="Reminders" hint={<span className={cn(permission === "denied" && "font-semibold text-bad-deep")}>{hint}</span>}>
      {supported && permission !== "denied" && (
        <Switch checked={subscribed} onChange={() => (busy ? undefined : subscribed ? disable() : enable())} label="Reminders" tone="accent" />
      )}
    </Row>
  );
}

function onTomorrow(onChange: () => void) {
  window.addEventListener(TOMORROW_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(TOMORROW_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** Tomorrow offline (src/lib/tomorrow.ts), and what its last run kept: "Tomorrow's files are on this device · 4 files, 18 MB". */
function TomorrowRow() {
  const on = useAppStore((s) => s.tomorrowOffline);
  const setOn = useAppStore((s) => s.setTomorrowOffline);
  const { today } = useToday();
  const state = parseTomorrow(useSyncExternalStore(onTomorrow, savedTomorrow));
  const kept = on && state ? tomorrowLine(state, today.date) : null;
  return (
    <Row
      icon={CloudDownload}
      label="Tomorrow offline"
      hint={kept && state ? `${kept} · ${state.ready} file${state.ready === 1 ? "" : "s"}, ${formatSize(state.bytes)}` : "The next day's files, each evening, up to 80 MB"}
    >
      <Switch checked={on} onChange={setOn} label="Tomorrow offline" tone="accent" />
    </Row>
  );
}

/**
 * Auto-download: every file in the folder is kept offline here, each new one as it syncs
 * (src/lib/pinKeeper.ts). Once they're all here, Study's meter goes and this row says so; tapped,
 * it lists them, with Remove all.
 */
function AutoDownloadRow() {
  const on = useAppStore((s) => s.autoDownload);
  const setOn = useAppStore((s) => s.setAutoDownload);
  const pins = useOfflinePins();
  const { files } = useStudyManifest();
  const [open, setOpen] = useState(false);
  const kept = offlineSummary(pins, files);
  const hint =
    kept.all.length && kept.done ? (
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" className="text-left hover:text-ink">
        {kept.count === 1 ? "The folder's file is" : `All ${kept.count} files are`} on this device · {formatSize(kept.used)}
      </button>
    ) : (
      "Every file downloads here for offline use, and each new one as soon as it syncs, while AcadKit is open"
    );
  return (
    <>
      <Row icon={ArrowDownToLine} label="Auto-download" hint={hint}>
        <Switch checked={on} onChange={setOn} label="Auto-download" tone="accent" />
      </Row>
      <OfflineSheet open={open} onOpenChange={setOpen} files={files} />
    </>
  );
}

/** Taps under the finger when you mark a class, tick a task or grade an answer; only where the device can tap. */
function HapticsRow() {
  const on = useAppStore((s) => s.haptics);
  const setOn = useAppStore((s) => s.setHaptics);
  if (!canTap()) return null;
  return (
    <Row icon={Vibrate} label="Haptics" hint="A light tap when you mark a class, tick a task or grade an answer">
      <Switch checked={on} onChange={setOn} label="Haptics" tone="accent" />
    </Row>
  );
}

/** Two-step sign-in, folded away: on or off at a glance. */
function TwoStepCard() {
  const { session } = useSession();
  return (
    <div className="card overflow-hidden p-0">
      <Disclosure icon={<Glyph icon={LockKeyhole} />} title="Two-step sign-in" detail={authenticator(session) ? "On" : "Off"}>
        <TwoStep />
      </Disclosure>
    </div>
  );
}

/** Settings, opened from the corner: who you are, then one short row per setting, the long lists folded away. */
export default function Settings() {
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="px-1 text-2xl font-extrabold tracking-tight lg:text-3xl">Settings</h1>

      <Section title="Account">
        <ProfileCard />
        <TwoStepCard />
      </Section>

      <Section title="Portal">
        <PortalGroup />
      </Section>

      <Section title="Academics">
        <Group>
          <TargetSgpaRow />
          <SemesterRow />
          <MedicalLeaveRow />
          <AutoMarkedRow />
        </Group>
        <SubjectsCard />
      </Section>

      <Section title="Look">
        <LookGroup />
      </Section>

      <Section title="Phone and Mac">
        <Group>
          <RemindersRow />
          <TomorrowRow />
          <AutoDownloadRow />
          <HapticsRow />
        </Group>
      </Section>

      <Section title="Assistant">
        <AssistantCard />
      </Section>

      <Section title="Data">
        <div className="card overflow-hidden p-0">
          <Disclosure icon={<Glyph icon={Database} />} title="Backup and reset" detail="Export, calendar file, import, start over">
            <DataActions />
          </Disclosure>
        </div>
      </Section>

      <footer className="space-y-4 pb-4 pt-2">
        <SignOutButton />
        {/* The build, for bug reports: the same tag every crash report carries. */}
        <p className="text-center text-xs text-muted tabular">
          AcadKit {VERSION}
          {COMMIT && ` · ${COMMIT}`}
          {" · "}
          <a href={notesFor(VERSION)} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-ink">
            What's new
          </a>
        </p>
      </footer>
    </div>
  );
}
