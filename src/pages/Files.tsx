import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { warmViewer } from "@/components/viewer/loaders";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { BookOpen, Check, ChevronLeft, ChevronRight, CircleAlert, CloudOff, FileX, Folder, FolderSync, Info, Loader2, RotateCcw, Search, Sparkles, Upload, X } from "lucide-react";
import { FileRow, SwipeToDelete } from "@/components/study/file-row";
import type { SearchScope } from "@/lib/searchScope";
import { StorageMeter } from "@/components/study/storage-meter";
import { useMediaQuery, WIDE } from "@/hooks/useMediaQuery";
import { OfflineMeter } from "@/components/study/offline-meter";
import { MacLine } from "@/components/mac-line";
import { PullToSync } from "@/components/study/pull-to-sync";
import { Input } from "@/components/ui/input";
import { EmptyState, Skeleton } from "@/components/ui/misc";
import { usePin } from "@/hooks/useData";
import {
  cancelStudyUpload,
  fetchCurriculum,
  fetchMacHeartbeat,
  fetchMacJobs,
  fetchPendingSemesterSwitch,
  fetchStudyUploads,
  fetchSemesterSwitch,
  fetchStudyStorage,
  uploadStudyFile,
} from "@/api/studyFiles";
import { fetchUnits } from "@/api/units";
import { MAX_UPLOAD_BYTES } from "@acadkit/core/uploads";
import type { SemesterSwitchStatus } from "@/api/studyFiles";
import { cn } from "@/lib/utils";
import { leftOut, serverUploadLines, syncNotes, type UploadLine } from "@/lib/uploadPhases";
import { useStudyDeletions } from "@/hooks/useStudyDeletions";
import { useStudyManifest } from "@/hooks/useStudyManifest";
import { useMacStatus } from "@/hooks/useMacStatus";
import { courseNames, titleCase } from "@/lib/curriculum";
import { baseName, formatSize, listFolder, prettyName, isHiddenFolder, isReferenceFolder, isSyllabusFile, searchFiles, type StudyFile } from "@/lib/studyFiles";

// The cards and their reviews load on their own; nothing in the folder waits for them.

/** A course code in a folder name: "OS_21CSC202J" → 21CSC202J. */
const COURSE_CODE = /(?<![A-Za-z0-9])(\d{2}[A-Z]{3}\d{3}[A-Z])(?![A-Za-z0-9])/;

/**
 * A syllabus filed away from its subject (Syllabi/, next semester's
 * courses) gets a button to that course's page. Inside the subject's own
 * folder the overview link already covers it.
 */
function courseLinkFor(f: StudyFile, folderSubject: string | null): string | null {
  if (!isSyllabusFile(f) || !f.subject_code) return null;
  return f.subject_code === folderSubject ? null : f.subject_code;
}

/** The overview link on a subject folder: see the call. */
function subjectOfFolder(top: string, files: StudyFile[]): string | null {
  const named = COURSE_CODE.exec(top)?.[1];
  if (named) return named;
  const codes = new Set(files.filter((f) => f.path.startsWith(`${top}/`) && f.subject_code).map((f) => f.subject_code!));
  return codes.size === 1 ? [...codes][0] : null;
}

/** A query this short matches everything and nothing by meaning. */
const MIN_DEEP = 3;

/** What to say when a search inside files fails, by why it failed. */
/** Loaded once a search inside files is sent. */
const InsideFiles = lazy(() => import("@/components/study/inside-files"));
/** The list beside the open file, on a wide window only. */
const StudySplit = lazy(() => import("@/components/study/study-split"));

function synced(at: number): string {
  return new Date(at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

export default function Files() {
  return <FilesInner />;
}

function FilesInner() {
  // Load the viewer while you browse, so the first file opens without waiting on it.
  useEffect(() => warmViewer(), []);
  const pin = usePin();
  // The folder you're in lives in the URL (?dir=…), so a subject page can link
  // straight to its folder and the back button steps back out of folders.
  const [params, setParams] = useSearchParams();
  const dir = params.get("dir") ?? "";
  // On a wide window a file opens beside the list (?open=…), and stays open across folders.
  const wide = useMediaQuery(WIDE);
  const open = params.get("open");
  const setParam = (key: "dir" | "open", value: string | null) =>
    setParams(
      (prev) => {
        const out = new URLSearchParams(prev);
        if (value) out.set(key, value);
        else out.delete(key);
        return out;
      },
      { replace: key === "open" }
    );
  const setDir = (d: string) => setParam("dir", d);
  const setOpen = (path: string | null) => setParam("open", path);
  // The row the list shares with an open file (StudySplit).
  const row = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  // ?q= (⌘K's "Search inside files") starts a search inside files at once.
  const [query, setQuery] = useState(() => params.get("q") ?? "");
  // The query last sent for a search inside files; results show while the box still says it.
  const [deep, setDeep] = useState<string | null>(() => params.get("q"));

  const { manifest, files } = useStudyManifest();
  // Written by each sync, beside the manifest (scripts/lib/storage.mjs).
  const storage = useQuery({
    queryKey: ["study-storage", pin, manifest.data?.syncedAt],
    queryFn: () => fetchStudyStorage(pin),
    enabled: !!manifest.data,
    staleTime: 5 * 60_000,
    retry: 1,
  });
  // The Mac moving on to the next semester's folder (scripts/lib/semester.mjs).
  const pendingSwitch = useQuery({
    queryKey: ["semester-switch-pending", pin],
    queryFn: () => fetchPendingSemesterSwitch(pin),
    refetchInterval: (q) => (q.state.data ? 60_000 : false),
    retry: 1,
  });
  const switchStatus = useQuery({
    queryKey: ["semester-switch", pin],
    queryFn: () => fetchSemesterSwitch(pin),
    refetchInterval: (q) => (pendingSwitch.data || q.state.data?.state === "running" ? 60_000 : false),
    retry: 1,
  });

  // Deleting (migration 032): shared with a subject's overview.
  const qc = useQueryClient();
  const { deletions, pendingByPath, available: canDelete, askDelete, askDeleteFolder, deleteWithUndo } = useStudyDeletions();
  const kept = useMemo(
    () => (deletions.data ?? []).filter((d) => d.status === "skipped" && files.some((f) => f.path === d.path)),
    [deletions.data, files]
  );
  // Uploads from here (migration 033): sent to the server, saved into the folder by the Mac, then synced back.
  const uploads = useQuery({
    queryKey: ["study-uploads", pin],
    queryFn: () => fetchStudyUploads(pin),
    refetchInterval: (q) => ((q.state.data ?? []).some((u) => u.status !== "skipped") ? 60_000 : false),
    retry: 1,
  });
  const pendingUploads = useMemo(() => (uploads.data ?? []).filter((u) => u.status === "pending"), [uploads.data]);
  // What the last sync left out or kept old (scripts/lib/skips.mjs), shared with the Mac line.
  const jobs = useQuery({ queryKey: ["mac-jobs", pin], queryFn: () => fetchMacJobs(pin), staleTime: 5 * 60_000, retry: 1 });
  const skipped = jobs.data?.jobs.sync?.skipped?.files;
  const heartbeat = useQuery({
    queryKey: ["study-heartbeat", pin],
    queryFn: () => fetchMacHeartbeat(pin),
    staleTime: 10 * 60_000,
    retry: 1,
  });
  const [now] = useState(() => Date.now());
  const mac = useMacStatus();
  // Live presence says otherwise when the Mac is on now.
  const macQuiet = heartbeat.data != null && now - heartbeat.data > 24 * 60 * 60_000 && mac !== "awake" && mac !== "syncing";
  const fileInput = useRef<HTMLInputElement>(null);

  const pendingCount = pendingByPath.size + pendingUploads.length;
  const prevPending = useRef(pendingCount);
  useEffect(() => {
    // Some went through on the Mac: the file list has changed.
    if (pendingCount < prevPending.current) qc.invalidateQueries({ queryKey: ["study-files", pin] });
    prevPending.current = pendingCount;
  }, [pendingCount, pin, qc]);
  // The Mac finished moving to the next semester: everything here is the new folder's.
  const switchedAt = switchStatus.data?.state === "done" ? switchStatus.data.at : null;
  useEffect(() => {
    if (switchedAt) qc.invalidateQueries({ queryKey: ["study-files", pin] });
  }, [switchedAt, pin, qc]);

  const refreshUploads = () => qc.invalidateQueries({ queryKey: ["study-uploads", pin] });
  // This device's part: each file shows as sending until the server has it, or as failed with why.
  const [sending, setSending] = useState<(UploadLine & { file: File; folder: string })[]>([]);
  const sendFiles = useMutation({
    mutationFn: async ({ list, folder }: { list: File[]; folder: string }) => {
      const batch = list.map((file) => ({
        id: crypto.randomUUID(),
        path: folder ? `${folder}/${file.name}` : file.name,
        size: file.size,
        phase: "sending" as const,
        text: "Sending to AcadKit…",
        file,
        folder,
      }));
      setSending((s) => [...s, ...batch]);
      let sent = 0;
      for (const b of batch) {
        try {
          await uploadStudyFile(pin, b.folder, b.file);
          sent++;
          setSending((s) => s.filter((x) => x.id !== b.id));
        } catch (err) {
          const why = (err as Error)?.message || "check your connection";
          setSending((s) => s.map((x) => (x.id === b.id ? { ...x, phase: "failed" as const, text: `Couldn't send: ${why}` } : x)));
        }
      }
      return sent;
    },
    onSuccess: (n) => {
      if (n) toast.success(`${n === 1 ? "File" : `${n} files`} sent. Your Mac saves ${n === 1 ? "it" : "them"} when it next syncs.`);
      refreshUploads();
    },
  });
  const retrySend = (id: string) => {
    const b = sending.find((x) => x.id === id);
    if (!b) return;
    setSending((s) => s.filter((x) => x.id !== id));
    sendFiles.mutate({ list: [b.file], folder: b.folder });
  };
  const cancelUpload = useMutation({
    mutationFn: cancelStudyUpload,
    onSuccess: refreshUploads,
    onError: () => toast.error("Couldn't cancel. The Mac may already have saved it."),
  });
  function pickFiles(list: FileList | null) {
    const chosen = Array.from(list ?? []);
    if (chosen.length === 0) return;
    const big = chosen.filter((f) => f.size > MAX_UPLOAD_BYTES);
    if (big.length) toast.error(`${big.map((f) => f.name).join(", ")}: over the 50 MB limit, skipped.`);
    const ok = chosen.filter((f) => f.size <= MAX_UPLOAD_BYTES);
    if (ok.length) sendFiles.mutate({ list: ok, folder: dir });
  }

  const listed = useMemo(() => new Set(files.map((f) => f.path)), [files]);
  const uploadLines = useMemo(
    () => [...sending, ...serverUploadLines(uploads.data ?? [], listed, now, macQuiet)],
    [sending, uploads.data, listed, now, macQuiet]
  );
  const notes = useMemo(() => syncNotes(skipped), [skipped]);
  const missing = useMemo(() => leftOut(skipped, listed), [skipped, listed]);
  const inDir = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "") === dir;

  const trimmed = query.trim();
  const searching = trimmed.length > 0;
  const deepActive = deep !== null && deep === trimmed;
  const view = useMemo(() => listFolder(files, dir), [files, dir]);
  const results = useMemo(() => (searching ? searchFiles(files, query) : []), [files, query, searching]);
  const shown = searching ? results : view.files;
  // Proper course names, so a syllabus shows as its course rather than
  // as "21CSE429T_Data_Science_for_IoT.pdf".
  const curriculum = useQuery({ queryKey: ["curriculum", pin], queryFn: () => fetchCurriculum(pin), staleTime: 60 * 60_000 });
  const unitsData = useQuery({ queryKey: ["units", pin], queryFn: () => fetchUnits(pin), staleTime: 5 * 60_000 });
  const names = useMemo(() => courseNames(curriculum.data, unitsData.data?.courses), [curriculum.data, unitsData.data]);
  const syllabusLabel = (f: StudyFile) => {
    if (!isSyllabusFile(f) || !f.subject_code) return {};
    // A course nobody lists still reads better without its code and
    // underscores: "21CSE373T_Streaming_Analytics.pdf" → "Streaming Analytics".
    const fromFile = baseName(f.path)
      .replace(/\.[a-z0-9]+$/i, "")
      .replace(new RegExp(f.subject_code, "i"), "")
      .replace(/[_-]+/g, " ")
      .replace(/\bsyllabus\b/i, "")
      .trim();
    const name = names.get(f.subject_code) ?? (fromFile ? titleCase(fromFile) : null);
    return name ? { title: name, note: `Syllabus · ${f.subject_code}` } : {};
  };
  // Search by meaning: sent on Enter, not per keystroke, among every file or the scope's.
  const [scope, setScope] = useState<SearchScope>({});
  const courseOf = (code: string) => names.get(code) ?? code;


  if (manifest.isLoading) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <Skeleton className="h-9 w-44" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (!manifest.data) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <h1 className="px-1 text-2xl font-extrabold tracking-tight lg:text-3xl">Study</h1>
        <section className="card">
          <EmptyState
            icon={FolderSync}
            title={manifest.isError ? "Couldn't load your files" : "No files synced yet"}
            description={
              manifest.isError
                ? "Check your connection and open this page again."
                : "On your Mac, run npm run sync:files in the AcadKit folder. Your study folder appears here on every device."
            }
            className="py-10"
          />
        </section>
      </div>
    );
  }

  const crumbs = dir ? dir.split("/") : [];
  // Inside a subject's folder: its code, for the overview link.
  const folderSubject = dir ? subjectOfFolder(crumbs[0], files) : null;

  // A subject's own folder ("Operating_Systems", "OS_21CSC202J") opens its
  // overview, which has everything the folder does and more; the folder is
  // one tap away from there. See subjectOfFolder for how it is recognised.
  const folderRow = (folder: { name: string; path: string; count: number }) => {
    const code = !dir ? subjectOfFolder(folder.name, files) : null;
    const Icon = code ? BookOpen : Folder;
    const body = (
      <>
        <Icon className="h-5 w-5 shrink-0 text-accent" strokeWidth={1.8} />
        <span className="min-w-0 flex-1">
          <span className="block wrap-break-word text-sm font-bold">{prettyName(folder.name)}</span>
        </span>
        <span className="shrink-0 text-xs font-semibold text-muted tabular">{folder.count}</span>
      </>
    );
    const row = (
      <button
        type="button"
        onClick={() => (code ? navigate(`/subject/${code}`) : setDir(folder.path))}
        className="flex w-full items-center gap-3 bg-surface px-4 py-3.5 text-left hover:rounded-2xl hover:outline-solid hover:outline-1 hover:outline-white/80 hover:outline-offset-[-6px]"
      >
        {body}
        <ChevronRight className="h-4 w-4 shrink-0 text-muted" />
      </button>
    );
    if (!canDelete) return <div key={folder.path}>{row}</div>;
    return (
      <SwipeToDelete key={folder.path} onDelete={() => askDeleteFolder(folder.path, files)} label={`Delete ${prettyName(folder.name)}`}>
        {row}
      </SwipeToDelete>
    );
  };


  const openFile = wide && open ? (files.find((f) => f.path === open) ?? null) : null;

  const page = (
    <>
      <PullToSync mac={mac} />
      <div className="-mt-2 flex items-center gap-3 px-1 pb-2">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-extrabold tracking-tight lg:text-3xl">Study</h1>
        </div>
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          disabled={sendFiles.isPending || uploads.isError}
          className="flex h-10 shrink-0 items-center gap-2 rounded-xl bg-surface-2 px-3 text-sm font-semibold text-ink transition-colors hover:bg-surface-2/70 disabled:opacity-45"
          aria-label={`Upload to ${dir ? prettyName(dir.split("/").pop()!) : manifest.data.root}`}
        >
          <Upload className="h-4 w-4" />
          {sendFiles.isPending ? "Sending…" : "Upload"}
        </button>
        <input
          ref={fileInput}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            pickFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {storage.data && <StorageMeter storage={storage.data} />}
      <OfflineMeter files={manifest.data.files} />

      {(pendingSwitch.data || switchStatus.data) && (
        <SwitchCard pending={pendingSwitch.data ?? null} status={switchStatus.data ?? null} now={now} />
      )}

      {macQuiet && (
        <section className="card flex items-start gap-3 border-bad/30 px-4 py-3">
          <CloudOff className="mt-0.5 h-4 w-4 shrink-0 text-bad-deep" />
          <p className="text-xs font-medium text-muted">
            <span className="font-semibold text-ink">Your Mac hasn't checked in since {synced(heartbeat.data!)}.</span> Files
            here may be out of date, and deletes and uploads wait until it's back on and online.
          </p>
        </section>
      )}

      <div className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        <Input
          id="files-search"
          // Not type="search": Safari and Chrome add their own clear button
          // to it, which sat next to this one as a second ✕.
          type="text"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && trimmed.length >= MIN_DEEP) setDeep(trimmed);
          }}
          placeholder="Search"
          className="pl-11 pr-11"
          aria-label="Search files"
        />
        {searching && (
          <button
            type="button"
            onClick={() => setQuery("")}
            className="absolute right-3 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-xl text-muted hover:text-ink"
            aria-label="Clear search"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {searching && trimmed.length >= MIN_DEEP && !deepActive && (
        <button
          type="button"
          onClick={() => setDeep(trimmed)}
          className="card flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-semibold transition-colors hover:bg-surface-2/60"
        >
          <Sparkles className="h-4 w-4 shrink-0 text-accent" />
          <span className="min-w-0 flex-1 truncate">Search inside files for “{trimmed}”</span>
          <ChevronRight className="h-4 w-4 shrink-0 text-muted" />
        </button>
      )}

      {kept.length > 0 && (
        <section className="card space-y-1 px-4 py-3">
          {kept.map((d) => (
            <p key={d.id} className="flex items-start gap-2 text-xs font-medium text-muted">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                Kept <span className="font-semibold text-ink">{baseName(d.path)}</span>: {d.note ?? "the Mac couldn't delete it"}.
              </span>
            </p>
          ))}
        </section>
      )}

      {deepActive && (
        <Suspense fallback={<p className="card px-4 py-6 text-center text-sm font-medium text-muted">Searching…</p>}>
          <InsideFiles query={deep!} files={files} label="Inside your files" scope={scope} onScope={setScope} everyFile courseName={courseOf} />
        </Suspense>
      )}

      {!searching && crumbs.length > 0 && (
        <nav className="flex flex-wrap items-center gap-1 px-1 text-sm font-semibold" aria-label="Folder path">
          <button
            type="button"
            onClick={() => setDir(crumbs.slice(0, -1).join("/"))}
            className="mr-1 flex h-8 w-8 items-center justify-center rounded-xl bg-surface-2 text-ink"
            aria-label="Up one folder"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button type="button" onClick={() => setDir("")} className="text-muted hover:text-ink">
            {manifest.data.root}
          </button>
          {crumbs.map((c, i) => (
            <span key={i} className="flex items-center gap-1">
              <ChevronRight className="h-3.5 w-3.5 text-muted" />
              <button
                type="button"
                onClick={() => setDir(crumbs.slice(0, i + 1).join("/"))}
                className={i === crumbs.length - 1 ? "text-ink" : "text-muted hover:text-ink"}
              >
                {prettyName(c)}
              </button>
            </span>
          ))}
        </nav>
      )}

      {!searching && folderSubject && crumbs.length === 1 && (
        <Link
          to={`/subject/${folderSubject}`}
          className="card flex items-center gap-3 px-4 py-3 text-sm font-semibold transition-colors hover:bg-surface-2/60"
        >
          <Sparkles className="h-4 w-4 shrink-0 text-accent" />
          <span className="min-w-0 flex-1">
            {prettyName(crumbs[0])} overview
            <span className="block text-xs font-medium text-muted">Tests, syllabus, files by unit and past-paper topics</span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-muted" />
        </Link>
      )}

      {/* Above the folders: the projects. */}

      <section className="card divide-y overflow-hidden p-0">
        {!searching && view.folders.filter((x) => !isReferenceFolder(dir, x.name) && !isHiddenFolder(dir, x.name)).map(folderRow)}

        {!searching &&
          uploadLines.filter((u) => inDir(u.path)).map((u) => {
            const Icon = UPLOAD_ICONS[u.phase];
            const server = uploads.data?.find((x) => x.id === u.id);
            return (
              <div key={u.id} className="flex w-full items-center gap-3 py-3.5 pl-4 pr-2" data-phase={u.phase}>
                <Icon
                  className={cn(
                    "h-5 w-5 shrink-0",
                    u.phase === "sending" && "animate-spin text-muted",
                    u.phase === "waiting" && "text-accent",
                    u.phase === "saved" && "text-good-deep",
                    (u.phase === "failed" || u.phase === "skipped") && "text-bad-deep"
                  )}
                  strokeWidth={1.8}
                />
                <span className={cn("min-w-0 flex-1", u.phase !== "failed" && u.phase !== "skipped" && "opacity-70")}>
                  <span className="block truncate text-sm font-semibold">{baseName(u.path)}</span>
                  <span className={cn("block truncate text-xs font-medium", u.phase === "failed" || u.phase === "skipped" ? "text-bad-deep" : "text-muted")}>{u.text}</span>
                </span>
                <span className="shrink-0 text-xs font-semibold text-muted tabular">{formatSize(u.size)}</span>
                {u.phase === "failed" && (
                  <button type="button" onClick={() => retrySend(u.id)} className={SIDE} aria-label={`Send ${baseName(u.path)} again`}>
                    <RotateCcw className="h-4 w-4" />
                  </button>
                )}
                {u.phase === "failed" && (
                  <button type="button" onClick={() => setSending((s) => s.filter((x) => x.id !== u.id))} className={SIDE} aria-label={`Dismiss ${baseName(u.path)}`}>
                    <X className="h-4 w-4" />
                  </button>
                )}
                {u.phase === "waiting" && server && (
                  <button type="button" onClick={() => cancelUpload.mutate(server)} className={SIDE} aria-label={`Cancel upload of ${baseName(u.path)}`}>
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            );
          })}

        {shown.map((f) => (
          <FileRow
            key={f.path}
            file={f}
            showFolder={searching}
            course={courseLinkFor(f, folderSubject)}
            {...syllabusLabel(f)}
            note={syllabusLabel(f).note ?? notes.get(f.path)}
            onDelete={canDelete ? () => askDelete(f) : undefined}
            onDeleteNow={canDelete ? () => deleteWithUndo(f) : undefined}
            swipeToDelete
            onOpen={wide ? () => setOpen(f.path) : undefined}
            current={openFile?.path === f.path}
          />
        ))}

        {!searching &&
          missing.filter((f) => inDir(f.path)).map((f) => (
            <div key={f.path} className="flex w-full items-center gap-3 py-3.5 pl-4 pr-4" data-phase="left-out">
              <FileX className="h-5 w-5 shrink-0 text-warn-deep" strokeWidth={1.8} />
              <span className="min-w-0 flex-1 opacity-70">
                <span className="block truncate text-sm font-semibold">{baseName(f.path)}</span>
                <span className="block truncate text-xs font-medium text-warn-deep">{f.text}</span>
              </span>
              {f.size != null && <span className="shrink-0 text-xs font-semibold text-muted tabular">{formatSize(f.size)}</span>}
            </div>
          ))}

        {!searching && view.folders.filter((x) => isReferenceFolder(dir, x.name) && !isHiddenFolder(dir, x.name)).map(folderRow)}

        {searching && results.length === 0 && (
          <p className="px-4 py-8 text-center text-sm font-medium text-muted">No file names match “{query.trim()}”.</p>
        )}
        {!searching && view.folders.length === 0 && view.files.length === 0 && (
          <p className="px-4 py-8 text-center text-sm font-medium text-muted">This folder is empty.</p>
        )}
      </section>

      {/* Below the folders: how the Mac's jobs went. */}
      {!dir && !searching && <MacLine />}
    </>
  );

  // One tree with a file open beside the list or not, so the list never remounts and keeps its focus.
  return (
    <div ref={row} className={openFile ? "flex items-start" : "mx-auto max-w-2xl"}>
      <div className="min-w-0 shrink-0 space-y-4" style={openFile ? { width: "var(--list, 40%)" } : undefined}>
        {page}
      </div>
      {openFile && (
        <Suspense fallback={null}>
          <StudySplit box={row} open={openFile} onOpen={setOpen} />
        </Suspense>
      )}
    </div>
  );
}

/** Each upload phase's icon: on its way, stuck here, with the Mac, saved, or refused. */
const UPLOAD_ICONS = { sending: Loader2, failed: CircleAlert, waiting: Upload, saved: Check, skipped: CircleAlert } as const;

const SIDE = "flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-muted hover:text-ink";

/** The Mac moving to the next semester's folder: waiting for it, working, done (for a few days), or stuck. */
function SwitchCard({ pending, status, now }: { pending: number | null; status: SemesterSwitchStatus | null; now: number }) {
  const recent = status && now - status.at < 3 * 24 * 60 * 60_000;
  let icon = <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-accent" />;
  let title: string;
  let body: string;
  if (pending) {
    title = `Moving to Semester ${pending}'s folder`;
    body = `Waiting for your Mac to pick it up - it checks every 3 minutes, so keep it on and online. It looks for ~/Documents/SRM_Sem${pending}.`;
  } else if (status?.state === "running") {
    title = `Moving to ${status.to}`;
    body = status.message ?? "Your Mac is syncing the new folder.";
  } else if (status?.state === "failed" && recent) {
    icon = <CloudOff className="mt-0.5 h-4 w-4 shrink-0 text-bad-deep" />;
    title = `Couldn't move to ${status.to ?? "the new folder"}`;
    body = status.message ?? "See the log on your Mac.";
  } else if (status?.state === "done" && recent) {
    icon = <FolderSync className="mt-0.5 h-4 w-4 shrink-0 text-accent" />;
    title = `Now on ${status.to}`;
    body = status.message ?? "";
  } else {
    return null;
  }
  return (
    <section className={cn("card flex items-start gap-3 px-4 py-3", status?.state === "failed" && !pending && "border-bad/30")} role="status">
      {icon}
      <p className="text-xs font-medium text-muted">
        <span className="block font-semibold text-ink">{title}</span>
        {body}
      </p>
    </section>
  );
}
