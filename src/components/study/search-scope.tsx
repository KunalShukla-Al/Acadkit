import { useMemo, type ReactNode } from "react";
import { scopeChoices, type SearchScope } from "@/lib/searchScope";
import type { StudyFile } from "@/lib/studyFiles";
import { cn } from "@/lib/utils";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-1.5 overflow-x-auto scrollbar-none" role="group" aria-label={label}>
      {children}
    </div>
  );
}

function Chip({ pressed, onClick, children, title }: { pressed: boolean; onClick: () => void; children: ReactNode; title?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={pressed}
      title={title}
      className={cn(
        "max-w-48 shrink-0 truncate rounded-full px-2.5 py-1 text-xs font-bold",
        pressed ? "bg-ink text-bg" : "bg-surface-2 text-muted hover:text-ink"
      )}
    >
      {children}
    </button>
  );
}

/**
 * What a search inside files looks through: a course (in Study's search), a unit of it, a kind
 * of file. Tapping a chosen chip widens the search again; changing course clears the unit.
 */
export function ScopeChips({
  files,
  scope,
  onChange,
  courseName,
}: {
  files: StudyFile[];
  scope: SearchScope;
  onChange: (scope: SearchScope) => void;
  courseName?: (code: string) => string;
}) {
  const { subjects, units, kinds } = useMemo(() => scopeChoices(files, scope), [files, scope]);
  if (!subjects.length && !units.length && !kinds.length) return null;
  return (
    <div className="space-y-1.5 px-4 py-2.5">
      {courseName && subjects.length > 0 && (
        <Row label="Course">
          {subjects.map(([code]) => (
            <Chip
              key={code}
              pressed={scope.subject === code}
              title={courseName(code)}
              onClick={() => onChange({ ...scope, subject: scope.subject === code ? undefined : code, unit: undefined })}
            >
              {courseName(code)}
            </Chip>
          ))}
        </Row>
      )}
      {units.length > 0 && (
        <Row label="Unit">
          {units.map(([n]) => (
            <Chip key={n} pressed={scope.unit === n} onClick={() => onChange({ ...scope, unit: scope.unit === n ? undefined : n })}>
              Unit {n}
            </Chip>
          ))}
        </Row>
      )}
      {kinds.length > 0 && (
        <Row label="Type">
          {kinds.map((k) => (
            <Chip key={k.kind} pressed={scope.kind === k.kind} onClick={() => onChange({ ...scope, kind: scope.kind === k.kind ? undefined : k.kind })}>
              {k.label}
            </Chip>
          ))}
        </Row>
      )}
    </div>
  );
}
