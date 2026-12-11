import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { motion, useMotionValue, useTransform } from "motion/react";
import { viewerHref } from "@/lib/viewer";
import { FileMenu } from "@/components/study/file-menu";
import { PinMark } from "@/components/study/pin-button";
import { useLongPress } from "@/hooks/useLongPress";
import { confirmTap } from "@/lib/haptics";
import { usePrefetchFile } from "@/hooks/usePrefetchFile";
import { useMorphLink } from "@/hooks/useMorphLink";
import { useViewerLinkState } from "@/hooks/useViewerLink";
import {
  File,
  FileCode,
  GraduationCap,
  FileImage,
  FileSpreadsheet,
  FileText,
  Presentation,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import {
  baseName,
  extOf,
  FILE_KINDS,
  formatSize,
  highlight,
  prettyName,
  pyqLabel,
  type StudyFile,
  type StudyHit,
} from "@/lib/studyFiles";
import { cn } from "@/lib/utils";

const ICONS: Record<string, LucideIcon> = {
  pdf: FileText,
  docx: FileText,
  md: FileText,
  txt: FileText,
  pptx: Presentation,
  xlsx: FileSpreadsheet,
  csv: FileSpreadsheet,
  png: FileImage,
  jpg: FileImage,
  jpeg: FileImage,
  c: FileCode,
  py: FileCode,
  java: FileCode,
  html: FileCode,
};

/**
 * One file. Held, or right-clicked, it opens its menu (FileMenu): keep offline, open on the Mac,
 * share, delete with Undo. With `swipeToDelete`, a swipe right asks to delete it too.
 */
export function FileRow({
  file,
  showFolder,
  onDelete,
  onDeleteNow,
  course,
  title,
  note,
  swipeToDelete,
  onOpen,
  current,
}: {
  file: StudyFile;
  showFolder: boolean;
  /** Ask, then delete: the swipe. */
  onDelete?: () => void;
  /** Delete at once, with Undo: the menu's Delete. */
  onDeleteNow?: () => void;
  /** A course code: a button beside the file opens that course's page (a syllabus filed away from its subject). */
  course?: string | null;
  /** Shown instead of the file name - a syllabus reads as its course's name. */
  title?: string | null;
  /** Shown under it instead of the folder. */
  note?: string | null;
  /** Swipe the row right to delete it, instead of a trash button beside it. */
  swipeToDelete?: boolean;
  /** Open the file somewhere other than the viewer (Study's preview beside the list); a ⌘-click still opens a tab. */
  onOpen?: () => void;
  /** The file open beside the list. */
  current?: boolean;
}) {
  const prefetch = usePrefetchFile();
  const viewerState = useViewerLinkState();
  const morph = useMorphLink("file-title", viewerState);
  // The menu mounts on its first opening and stays, so it can close with its animation.
  const [menu, setMenu] = useState<boolean | null>(null);
  const openMenu = () => {
    confirmTap(10);
    setMenu(true);
  };
  const hold = useLongPress(openMenu);
  const Icon = ICONS[extOf(file.path)] ?? File;
  const folder = file.path.includes("/") ? file.path.slice(0, file.path.lastIndexOf("/")) : "";
  const body = (
    <>
      <Icon className="h-5 w-5 shrink-0 text-muted" strokeWidth={1.8} />
      <span className="min-w-0 flex-1">
        <span data-morph-from className="line-clamp-2 block wrap-break-word text-sm font-semibold">
          {title || baseName(file.path)}
        </span>
        {note ? (
          <span className="block truncate text-xs font-medium text-muted">{note}</span>
        ) : (
          showFolder &&
          folder && <span className="block truncate text-xs font-medium text-muted">{prettyName(folder)}</span>
        )}
        {pyqLabel(file) && (
          <span className="block truncate text-[11px] font-bold text-warn-deep">{pyqLabel(file)}</span>
        )}
      </span>
      <PinMark path={file.path} />
      <span className="shrink-0 text-xs font-semibold text-muted tabular">
        {formatSize(file.size)}
      </span>
    </>
  );
  const row = "flex min-w-0 flex-1 items-center gap-3 py-3.5 pl-4 text-left";
  // Opens in the app's viewer. Not natively draggable: a browser's own
  // link drag would swallow the swipe.
  const main = (
    <Link
      to={viewerHref(file.path)}
      state={viewerState}
      draggable={false}
      data-path={file.path}
      aria-current={current ? "true" : undefined}
      onClick={
        onOpen
          ? (e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
              e.preventDefault();
              onOpen();
            }
          : morph
      }
      {...prefetch(file)}
      {...hold}
      // iOS's own preview and text selection would take the hold.
      className={`${row} select-none [-webkit-touch-callout:none]`}
    >
      {body}
    </Link>
  );
  const side = "flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-muted hover:text-ink";
  const swipe = swipeToDelete && !!onDelete;
  const content = (
    <div
      className={cn(
        "flex w-full items-center gap-1 pr-2 hover:rounded-2xl hover:outline-solid hover:outline-1 hover:outline-white/80 hover:outline-offset-[-6px]",
        current ? "bg-accent/10" : "bg-surface"
      )}
    >
      {main}
      {course && (
        <Link
          to={`/subject/${course}`}
          className={`${side} text-accent hover:text-accent`}
          aria-label={`Open the ${course} course page`}
          data-tip="Course page: chapters and topics"
        >
          <GraduationCap className="h-4 w-4" />
        </Link>
      )}
      <span className="w-2" />
      <button type="button" onClick={openMenu} aria-haspopup="dialog" className="sr-only">
        More for {baseName(file.path)}
      </button>
      {menu !== null && <FileMenu file={file} open={menu} onOpenChange={setMenu} onDelete={onDeleteNow} />}
    </div>
  );
  if (!swipe) return content;
  return <SwipeToDelete onDelete={onDelete!} label={`Delete ${baseName(file.path)}`}>{content}</SwipeToDelete>;
}

/** How far right a row has to be dragged to count as "delete it". */
const SWIPE_DELETE_PX = 96;

/** Drag right to delete. */
export function SwipeToDelete({ children, onDelete, label }: { children: React.ReactNode; onDelete: () => void; label: string }) {
  const x = useMotionValue(0);
  // Invisible until the row actually moves: at rest the strip showed through
  // a touched row's highlight as a red "Delete".
  const reveal = useTransform(x, [0, 8, SWIPE_DELETE_PX], [0, 0.35, 1]);
  const dragged = useRef(false);
  return (
    <div className="relative overflow-hidden">
      <motion.div
        aria-hidden
        style={{ opacity: reveal }}
        className="absolute inset-0 flex items-center gap-2 bg-bad pl-5 text-sm font-bold text-white"
      >
        <Trash2 className="h-4 w-4" /> Delete
      </motion.div>
      <motion.div
        drag="x"
        dragDirectionLock
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={{ left: 0, right: 0.7 }}
        dragSnapToOrigin
        style={{ x, touchAction: "pan-y" }}
        onDragStart={() => (dragged.current = true)}
        onDragEnd={(_, info) => {
          if (info.offset.x > SWIPE_DELETE_PX) onDelete();
          // Cleared after the click this drag would otherwise fire.
          setTimeout(() => (dragged.current = false), 0);
        }}
        onClickCapture={(e) => {
          if (dragged.current) {
            e.preventDefault();
            e.stopPropagation();
          }
        }}
        className="relative"
      >
        {children}
      </motion.div>
      <button type="button" onClick={onDelete} className="sr-only">
        {label}
      </button>
    </div>
  );
}

/** The part of a passage worth reading, with the query's words marked. */
export function Snippet({ content, query }: { content: string; query: string }) {
  return (
    <span className="mt-1 line-clamp-3 block text-xs font-medium text-ink/80">
      {highlight(content, query).map((part, i) =>
        part.hit ? (
          <mark key={i} className="rounded-sm bg-accent/20 px-0.5 font-semibold text-ink">
            {part.text}
          </mark>
        ) : (
          <span key={i}>{part.text}</span>
        )
      )}
    </span>
  );
}

/**
 * A file found by meaning: where it's from (its course, when the search spans courses, then its
 * unit and kind, or its folder when untagged), the pages that matched, and its best passage with
 * the words that matched. A PDF opens at that passage's page.
 */
export function SearchHitRow({ file, hits, query, course }: { file: StudyFile; hits: StudyHit[]; query: string; course?: string | null }) {
  const prefetch = usePrefetchFile();
  const viewerState = useViewerLinkState();
  const morph = useMorphLink("file-title", viewerState);
  const Icon = ICONS[extOf(file.path)] ?? File;
  const folder = file.path.includes("/") ? file.path.slice(0, file.path.lastIndexOf("/")) : "";
  const best = hits[0];
  const pages = [...new Set(hits.map((h) => h.page).filter((p): p is number => p !== null))];
  const kind = file.kind && file.kind !== "other" ? FILE_KINDS.find((k) => k.kind === file.kind)?.label : null;
  const source = [course, file.unit != null && `Unit ${file.unit}`, kind].filter(Boolean);
  const body = (
    <>
      <Icon className="mt-0.5 h-5 w-5 shrink-0 text-muted" strokeWidth={1.8} />
      <span className="min-w-0 flex-1">
        <span data-morph-from className="line-clamp-2 block wrap-break-word text-sm font-semibold">
          {baseName(file.path)}
        </span>
        <span className="block truncate text-xs font-medium text-muted">
          {[...(source.length ? source : [folder && prettyName(folder)]), pages.length > 0 && `p. ${pages.slice(0, 4).join(", ")}${pages.length > 4 ? "…" : ""}`]
            .filter(Boolean)
            .join(" · ")}
        </span>
        <Snippet content={best.content} query={query} />
      </span>
    </>
  );
  const row = "flex w-full items-start gap-3 px-4 py-3.5 text-left";
  // A PDF opens at the page the passage is on.
  return (
    <Link
      to={viewerHref(file.path, extOf(file.path) === "pdf" ? best.page : null)}
      state={viewerState}
      onClick={morph}
      {...prefetch(file)}
      className={`${row} hover:rounded-2xl hover:outline-solid hover:outline-1 hover:outline-white/80 hover:outline-offset-[-6px]`}
    >
      {body}
    </Link>
  );
}
