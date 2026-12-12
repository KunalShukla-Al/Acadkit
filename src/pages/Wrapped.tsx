import { useMemo, useRef, useState, type CSSProperties } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, Loader2, Share2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/misc";
import { AnimatedNumber } from "@/components/viz/animated-number";
import {
  useAttendance,
  useMarks,
  usePortalSnapshots,
  useSettings,
  useSubjects,
} from "@/hooks/useData";
import { computeOverallAttendance } from "@acadkit/core/attendance";
import { buildEffectiveMap, semesterWindow } from "@acadkit/core/calendar";
import { groupMarksBySubject } from "@acadkit/core/grades";
import { computeSgpa } from "@acadkit/core/plan";
import { buildWrapped, type Wrapped as WrappedData } from "@/lib/wrapped";
import { renderWrappedCard, shareCard } from "@/lib/shareCard";
import { COPY } from "@/lib/copy";
import { say, VOICE } from "@/lib/voice";
import { useTone } from "@/hooks/useTone";
import { useAppStore } from "@/store/app";
import { cn } from "@/lib/utils";
import { useDialog } from "@/hooks/useDialog";
import { requestSemesterSwitch } from "@/api/studyFiles";
import { updateSettings } from "@/api/settings";
import { clearAcademicData } from "@/api/account";

/** The semester as a set of cards you swipe through. */

interface Slide {
  id: string;
  render: () => React.ReactNode;
}

/**
 * The deck's three faces, in turn. Each sets the text colours for its own background, so a slide
 * reads the same on any face. The colour utilities resolve at the root, so the --color-* values
 * are set here, not the theme's raw tokens.
 */
const FACES: Array<{ className: string; style?: CSSProperties }> = [
  {
    className: "bg-brand",
    style: {
      "--color-ink": "hsl(var(--brand-ink))",
      "--color-muted": "hsl(var(--brand-ink) / 0.62)",
      "--color-good-deep": "hsl(var(--brand-ink))",
      "--color-bad-deep": "hsl(var(--brand-ink))",
      "--line": "var(--brand-ink)",
      color: "hsl(var(--brand-ink))",
    } as CSSProperties,
  },
  {
    className: "border-2 border-white/15",
    style: {
      background: "#0f0f0f",
      "--color-ink": "#fafafa",
      "--color-muted": "#a3a3a3",
      "--color-good-deep": "#4ade80",
      "--color-bad-deep": "#f87171",
      "--line": "0 0% 100%",
      color: "#fafafa",
    } as CSSProperties,
  },
  { className: "card" },
];

/** Where the top card and the two fanned behind it sit. */
const DEPTH = [
  { x: 0, y: 0, rotate: 0, scale: 1, opacity: 1 },
  { x: 12, y: 14, rotate: 3, scale: 0.95, opacity: 1 },
  { x: -12, y: 26, rotate: -3, scale: 0.9, opacity: 1 },
];
const OFF_LEFT = { x: "-115%", y: 0, rotate: -14, scale: 1, opacity: 0 };
const BEHIND = { x: 0, y: 40, rotate: 0, scale: 0.85, opacity: 0 };

export default function Wrapped() {
  const tone = useTone();
  const location = useLocation();
  // Set by History's archive flow; nothing else links here.
  const [archived] = useState(
    () => (location.state as { archived?: string } | null)?.archived ?? null
  );
  const { data: subjects } = useSubjects();
  const { data: attendance } = useAttendance();
  const { data: snapshots } = usePortalSnapshots();
  const { data: marks } = useMarks();
  const { data: settings } = useSettings();
  const localName = useAppStore((s) => s.name);
  const name = (settings?.name || localName || "").trim();

  const overall = useMemo(
    () => computeOverallAttendance(subjects ?? [], attendance ?? [], snapshots ?? []),
    [subjects, attendance, snapshots]
  );
  const semStart = settings?.sem_start ?? null;
  const semEnd = settings?.sem_end ?? null;
  const effMap = useMemo(
    () =>
      buildEffectiveMap(
        settings?.declared_holidays ?? [],
        semesterWindow({ sem_start: semStart, sem_end: semEnd })
      ),
    [settings?.declared_holidays, semStart, semEnd]
  );

  const data = useMemo(
    () => buildWrapped(overall.subjects, attendance ?? [], effMap, marks ?? [], subjects ?? []),
    [overall.subjects, attendance, effMap, marks, subjects]
  );
  const sgpa = useMemo(
    () => computeSgpa(subjects ?? [], groupMarksBySubject(marks ?? [])).sgpa,
    [subjects, marks]
  );

  const [index, setIndex] = useState(0);
  // Which way the deck last moved: forward flies the top card off, back brings one in from the left.
  const [dir, setDir] = useState(1);
  const [sharing, setSharing] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);

  const slides = useMemo(
    () => buildSlides(data, sgpa, tone, name),
    [data, sgpa, tone, name]
  );

  const go = (delta: number) => {
    setDir(delta);
    setIndex((i) => Math.min(slides.length - 1, Math.max(0, i + delta)));
  };

  /** A drag ends in a click too, and a tap advances, so the click that follows a drag is ignored. */
  const dragged = useRef(false);

  async function onShare() {
    setSharing(true);
    setShareNote(null);
    try {
      const blob = await renderWrappedCard({
        title: say(VOICE.wrappedTitle, tone),
        heroValue: String(data.hours),
        heroLabel: say(VOICE.wrappedHours, tone, data.hours),
        /** Four slots, filled in priority order and truncated by the renderer. */
        stats: [
          { value: String(data.attended), label: say(VOICE.wrappedAttended, tone), color: "#4ade80" },
          { value: String(data.missed), label: say(VOICE.wrappedMissed, tone), color: "#fb7185" },
          ...(data.bestResult
            ? [
                {
                  value: `${data.bestResult.obtained}/${data.bestResult.max}`,
                  label: `best: ${data.bestResult.subject}`,
                  color: data.bestResult.color,
                },
              ]
            : []),
          ...(data.cleanStreak > 0
            ? [{ value: String(data.cleanStreak), label: "day clean streak" }]
            : []),
          ...(data.best
            ? [
                {
                  value: `${Math.round(data.best.percentage)}%`,
                  label: data.best.name,
                  color: data.best.color,
                },
              ]
            : []),
        ],
        footer: "AcadKit",
      });
      const how = await shareCard(blob, "acadkit-wrapped.png");
      setShareNote(how === "shared" ? "Shared." : "Saved to your downloads.");
    } catch (err) {
      setShareNote((err as Error)?.message ?? "Couldn't make the image.");
    } finally {
      setSharing(false);
    }
  }

  if (!archived) return <Navigate to="/history" replace />;

  if (data.empty) {
    return (
      <div className="space-y-4">
        <BackLink />
        <EmptyState
          icon={Share2}
          title={say(VOICE.wrappedTitle, tone)}
          description={say(VOICE.wrappedEmpty, tone)}
        />
        <StartFresh label={archived} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <BackLink />
      <p className="flex items-center gap-1.5 px-1 text-xs font-bold uppercase tracking-widest text-muted">
        <Sparkles className="h-3.5 w-3.5 text-accent" /> {archived} · that's a wrap
      </p>

      {/* Story progress: one segment per slide, filled up to where you are. */}
      <div className="-my-2 flex gap-1.5 px-1">
        {slides.map((s, i) => (
          <button
            key={s.id}
            onClick={() => setIndex(i)}
            aria-label={`Card ${i + 1} of ${slides.length}`}
            aria-current={i === index}
            className="group flex-1 py-2"
          >
            <span className="block h-1 overflow-hidden rounded-full bg-ink/10">
              <motion.span
                className="block h-full rounded-full bg-accent"
                initial={false}
                animate={{ scaleX: i <= index ? 1 : 0 }}
                style={{ originX: 0 }}
                transition={{ type: "spring", stiffness: 220, damping: 28 }}
              />
            </span>
          </button>
        ))}
      </div>

      {/* The deck: the card on top, the next two fanned behind it. Drag the top one away, or tap it, for the next. */}
      <div className="grid select-none pb-8">
        <AnimatePresence initial={false} custom={dir}>
          {[2, 1, 0].map((depth) => {
            const at = index + depth;
            if (at >= slides.length) return null;
            const slide = slides[at];
            const face = FACES[at % FACES.length];
            const top = depth === 0;
            return (
              <motion.section
                key={slide.id}
                custom={dir}
                variants={{
                  enter: (d: number) => (d < 0 ? OFF_LEFT : BEHIND),
                  leave: (d: number) => (d > 0 ? OFF_LEFT : BEHIND),
                }}
                initial="enter"
                animate={DEPTH[depth]}
                exit="leave"
                transition={{ type: "spring", stiffness: 300, damping: 30 }}
                drag={top ? "x" : false}
                dragSnapToOrigin
                onDragStart={() => (dragged.current = true)}
                onDragEnd={(_, info) => {
                  setTimeout(() => (dragged.current = false), 300);
                  if (info.offset.x < -60) go(1);
                  else if (info.offset.x > 60) go(-1);
                }}
                onClick={
                  top
                    ? () => {
                        if (!dragged.current) go(1);
                      }
                    : undefined
                }
                aria-hidden={!top}
                style={{ ...face.style, zIndex: 10 - depth }}
                className={cn(
                  "flex min-h-88 flex-col justify-center rounded-[var(--radius-card)] p-7 [grid-area:1/1]",
                  face.className,
                  top ? "cursor-pointer touch-pan-y" : "pointer-events-none"
                )}
              >
                {top && slide.render()}
              </motion.section>
            );
          })}
        </AnimatePresence>
      </div>

      <div className="flex items-center gap-2 px-1">
        <Button
          variant="secondary"
          className="flex-1"
          onClick={() => go(-1)}
          disabled={index === 0}
        >
          Back
        </Button>
        {index < slides.length - 1 ? (
          <Button className="flex-1" onClick={() => go(1)}>
            Next
          </Button>
        ) : (
          <Button className="flex-1" onClick={onShare} disabled={sharing}>
            <Share2 className="h-4 w-4" />
            {sharing ? "Rendering…" : say(VOICE.wrappedShare, tone)}
          </Button>
        )}
      </div>
      {shareNote && (
        <p className="px-1 text-center text-xs font-semibold text-muted">{shareNote}</p>
      )}
      {/* Only after the last card: the recap first, then the goodbye. */}
      {index === slides.length - 1 && <StartFresh label={archived} />}
    </div>
  );
}

/**
 * The step archiving used to ask straight away. It clears the term the
 * cards above were counted from, so it waits until they've been seen.
 */
function StartFresh({ label }: { label: string }) {
  const { confirm } = useDialog();
  const pin = useAppStore((s) => s.pin)!;
  const { data: settings } = useSettings();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  // The semester this one hands over to, and whether the Mac's study folder moves with it.
  const next = (settings?.semester ?? 0) + 1;
  const [moveFolder, setMoveFolder] = useState(true);

  async function start() {
    const ok = await confirm({
      title: `Start Semester ${next}?`,
      body: `${label} is saved in History with its grades, attendance and marks. This clears its subjects, timetable, attendance, marks and study log - and this recap with them.${
        moveFolder
          ? ` Your Mac then moves to ~/Documents/SRM_Sem${next}: this semester's folder goes to its Trash, and its files, search and progress leave AcadKit.`
          : ""
      }`,
      confirmLabel: "Clear and start fresh",
      destructive: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await clearAcademicData(pin);
      if (settings) await updateSettings(pin, { semester: next });
      if (moveFolder) {
        // The Mac does the rest at its next auto-sync (scripts/lib/semester.mjs); Study shows how it went.
        await requestSemesterSwitch(pin, next).catch(() =>
          toast.error("Couldn't ask your Mac to switch folders", {
            description: `On the Mac, in the AcadKit folder: npm run semester:switch -- ${next}`,
          })
        );
      }
      // Leave before the refetch, so the recap isn't seen emptying out.
      navigate("/", { replace: true });
      toast.success(COPY.semesterCleared());
      await qc.invalidateQueries();
    } catch (err) {
      toast.error("Couldn't clear the semester", {
        description: err instanceof Error ? err.message : undefined,
      });
      setBusy(false);
    }
  }

  return (
    <section className="card space-y-3 p-5">
      <p className="text-sm font-semibold text-muted">
        Screenshot what you want to keep - this recap goes when the new semester starts.
      </p>
      <label className="flex items-start gap-3 rounded-xl bg-surface-2/40 px-3 py-2.5">
        <input
          type="checkbox"
          className="mt-1 h-4 w-4 accent-[hsl(var(--accent))]"
          checked={moveFolder}
          onChange={(e) => setMoveFolder(e.target.checked)}
        />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">Move my Mac to Semester {next}'s folder</span>
          <span className="block text-[11px] font-medium text-muted">
            ~/Documents/SRM_Sem{next} becomes your Study files. This semester's folder goes to your Mac's Trash, and its files and
            progress leave AcadKit - History keeps its grades, attendance and marks.
          </span>
        </span>
      </label>
      <div className="flex gap-2">
        <Button variant="secondary" className="flex-1" onClick={() => navigate("/history")}>
          Not yet
        </Button>
        <Button className="flex-1" onClick={start} disabled={busy}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          Start the new semester
        </Button>
      </div>
    </section>
  );
}

function BackLink() {
  return (
    <Link
      to="/history"
      className="inline-flex items-center gap-1.5 px-1 text-sm font-semibold text-muted"
    >
      <ArrowLeft className="h-4 w-4" /> History
    </Link>
  );
}

/**
 * Slides are built from what exists.
 *
 * A slide with no data isn't rendered with a dash - it's absent. Nine
 * true cards beat twelve with three shrugs in them.
 */
function buildSlides(
  data: WrappedData,
  sgpa: number | null,
  tone: ReturnType<typeof useTone>,
  name: string
): Slide[] {
  const slides: Slide[] = [
    {
      id: "intro",
      render: () => (
        <>
          <p className="text-xs font-bold uppercase tracking-[0.22em] text-muted">
            {say(VOICE.wrappedTitle, tone)}
          </p>
          <h2 className="mt-3 text-4xl font-extrabold leading-tight">
            {name ? `${name},` : ""}
          </h2>
          <p className="mt-1 text-2xl font-bold text-muted">{say(VOICE.wrappedIntro, tone)}</p>
        </>
      ),
    },
    {
      id: "hours",
      render: () => (
        <Big
          value={data.hours}
          label={say(VOICE.wrappedHours, tone, data.hours)}
          detail={`${data.attended} classes × 50 minutes`}
        />
      ),
    },
    {
      id: "split",
      render: () => (
        <>
          <Big value={data.attended} label={say(VOICE.wrappedAttended, tone)} tint="text-good-deep" />
          <div className="mt-6 border-t pt-5">
            <Big
              value={data.missed}
              label={say(VOICE.wrappedMissed, tone)}
              tint="text-bad-deep"
              small
            />
          </div>
        </>
      ),
    },
  ];

  if (data.best && data.worst) {
    slides.push({
      id: "subjects",
      render: () => (
        <>
          <Highlight
            heading={say(VOICE.wrappedBest, tone)}
            name={data.best!.name}
            pct={data.best!.percentage}
            color={data.best!.color}
          />
          <div className="mt-6 border-t pt-5">
            <Highlight
              heading={say(VOICE.wrappedWorst, tone)}
              name={data.worst!.name}
              pct={data.worst!.percentage}
              color={data.worst!.color}
            />
          </div>
        </>
      ),
    });
  }

  if (data.cleanStreak > 0) {
    slides.push({
      id: "streak",
      render: () => (
        <Big
          value={data.cleanStreak}
          label={say(VOICE.wrappedStreak, tone, data.cleanStreak)}
          detail={`across ${data.daysMarked} days you marked`}
        />
      ),
    });
  }

  slides.push({
    id: "worst-day",
    render: () =>
      data.worstDayOrder ? (
        <Big
          value={data.worstDayOrder.missed}
          label={say(VOICE.wrappedWorstDay, tone, data.worstDayOrder.dayOrder, data.worstDayOrder.missed)}
          detail={`classes missed on Day ${data.worstDayOrder.dayOrder}`}
        />
      ) : (
        <p className="text-3xl font-extrabold leading-tight">
          {say(VOICE.wrappedNoAbsence, tone)}
        </p>
      ),
  });

  if (data.bestResult) {
    slides.push({
      id: "best-result",
      render: () => {
        const r = data.bestResult!;
        return (
          <>
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-muted">
              {say(VOICE.wrappedBestResult, tone)}
            </p>
            <p className="mt-3 text-6xl font-extrabold tabular">
              {r.obtained}
              <span className="text-2xl text-muted">/{r.max}</span>
            </p>
            <p className="mt-2 flex items-start gap-2.5 text-xl font-extrabold">
              <span
                aria-hidden
                className="mt-2 h-3 w-3 shrink-0 rounded-full"
                style={{ background: r.color }}
              />
              <span className="line-clamp-2">{r.subject}</span>
            </p>
            <p className="mt-1 text-xs font-medium text-muted">
              {r.label} · {Math.round(r.percentage)}%
            </p>
          </>
        );
      },
    });
  }

  if (data.marksTotal) {
    slides.push({
      id: "marks-total",
      render: () => (
        <Big
          value={data.marksTotal!.obtained}
          label={say(VOICE.wrappedTotalMarks, tone)}
          detail={`out of ${data.marksTotal!.max} across ${data.componentsGraded} component${
            data.componentsGraded === 1 ? "" : "s"
          }`}
        />
      ),
    });
  }

  if (sgpa !== null) {
    slides.push({
      id: "sgpa",
      render: () => (
        <Big value={sgpa} decimals={2} label="predicted SGPA" detail="from internals so far" />
      ),
    });
  }

  slides.push({
    id: "summary",
    render: () => (
      <>
        <p className="text-xs font-bold uppercase tracking-[0.22em] text-muted">{say(VOICE.wrappedTitle, tone)}</p>
        <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-6">
          <Stat value={data.hours} label={say(VOICE.wrappedHours, tone, data.hours)} />
          <Stat value={data.attended} label={say(VOICE.wrappedAttended, tone)} />
          <Stat value={data.missed} label={say(VOICE.wrappedMissed, tone)} />
          {sgpa !== null ? (
            <Stat value={sgpa.toFixed(2)} label="predicted SGPA" />
          ) : data.cleanStreak > 0 ? (
            <Stat value={data.cleanStreak} label="day clean streak" />
          ) : null}
        </div>
      </>
    ),
  });

  return slides;
}

function Stat({ value, label }: { value: number | string; label: string }) {
  return (
    <div className="min-w-0">
      <p className="text-4xl font-extrabold tabular">{value}</p>
      <p className="mt-1 text-xs font-bold leading-snug">{label}</p>
    </div>
  );
}

function Big({
  value,
  label,
  detail,
  tint,
  decimals = 0,
  small,
}: {
  value: number;
  label: string;
  detail?: string;
  tint?: string;
  decimals?: number;
  small?: boolean;
}) {
  return (
    <div>
      <p className={cn("font-extrabold tabular", small ? "text-5xl" : "text-7xl", tint)}>
        <AnimatedNumber value={value} decimals={decimals} />
      </p>
      <p className={cn("mt-1 font-bold", small ? "text-base" : "text-xl")}>{label}</p>
      {detail && <p className="mt-1 text-xs font-medium text-muted">{detail}</p>}
    </div>
  );
}

function Highlight({
  heading,
  name,
  pct,
  color,
}: {
  heading: string;
  name: string;
  pct: number;
  color: string;
}) {
  return (
    <div>
      <p className="text-xs font-bold uppercase tracking-[0.18em] text-muted">{heading}</p>
      <p className="mt-1.5 flex items-start gap-2.5 text-2xl font-extrabold">
        <span
          aria-hidden
          className="mt-2 h-3 w-3 shrink-0 rounded-full"
          style={{ background: color }}
        />
        <span className="line-clamp-2">{name}</span>
      </p>
      <p className="mt-1 text-3xl font-extrabold tabular">{Math.round(pct)}%</p>
    </div>
  );
}
