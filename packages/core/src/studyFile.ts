/** A file of the study folder, as the sync (scripts/sync-study-folder.mjs) writes it in <pin>/manifest.json. */

export interface StudyFile {
  /** Path inside the synced folder, "/"-separated, e.g. "OS_21CSC202J/02_Notes/Unit1.pdf". */
  path: string;
  size: number;
  /** Last-modified time on the Mac, epoch ms. */
  mtime: number;
  /** Storage object key: "<device_id>/blobs/<sha256>.<ext>". */
  key: string;
  /**
   * Read off the path by the sync (scripts/lib/tags.mjs). Absent in a
   * manifest written before tagging.
   */
  subject_code?: string | null;
  unit?: number | null;
  kind?: FileKind;
  /**
   * A converted copy the viewer can read, for formats no browser can
   * (.doc → .docx, .ppt → .pdf), made on the Mac at sync
   * (scripts/lib/renditions.mjs). Absent when the Mac couldn't convert.
   */
  preview?: { key: string; ext: string } | null;
  /**
   * A past paper that isn't plainly this course's current paper, from the past-paper export via the sync
   * (scripts/lib/paperbank.mjs): set by an older regulation ("old"), filed from another course as
   * the nearest material ("neighbour"), or scanned too badly to read well. Absent when it is fine.
   */
  pyq?: { status?: "old" | "neighbour"; quality?: "fair" | "poor" } | null;
}

/** A short label for a past paper's note ("old syllabus · poor scan"), or null. */
export function pyqLabel(f: StudyFile): string | null {
  const parts = [
    f.pyq?.status === "old" ? "old syllabus" : f.pyq?.status === "neighbour" ? "another course's paper" : null,
    f.pyq?.quality === "poor" ? "poor scan" : null,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

export type FileKind =
  | "notes"
  | "lab"
  | "guide"
  | "project"
  | "pyq"
  | "solved"
  | "syllabus"
  | "assignment"
  | "whatsapp"
  | "other";

/** The kinds in the order a subject's files show them, with their names. */
export const FILE_KINDS: { kind: FileKind; label: string }[] = [
  { kind: "notes", label: "Notes" },
  { kind: "guide", label: "Guides & prep" },
  { kind: "lab", label: "Lab" },
  { kind: "assignment", label: "Assignments" },
  { kind: "project", label: "Project" },
  { kind: "pyq", label: "Past papers" },
  { kind: "solved", label: "Solved papers" },
  { kind: "syllabus", label: "Syllabus & plan" },
  { kind: "whatsapp", label: "From WhatsApp" },
  { kind: "other", label: "Other" },
];

export interface StudyManifest {
  version: 1;
  /** Name of the folder on the Mac, e.g. "SRM_Sem3". */
  root: string;
  /** When the sync ran, epoch ms. */
  syncedAt: number;
  files: StudyFile[];
}
