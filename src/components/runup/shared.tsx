import { Target } from "lucide-react";
import { Dot } from "@/components/ui/misc";
import type { RunupTarget } from "@/lib/runup";
import { subjectShort } from "@acadkit/core/subjectShort";
import { cn } from "@/lib/utils";
import type { Subject } from "@acadkit/core/types";

export const caption = "eyebrow text-muted";

/** "FDS" with its colour dot, or nothing when the code isn't one of your subjects. */
export function SubjectTag({ subject, className }: { subject: Subject | null; className?: string }) {
  if (!subject) return null;
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs font-semibold text-muted", className)}>
      <Dot color={subject.color_hex} className="h-1.5 w-1.5" />
      {subjectShort(subject)}
    </span>
  );
}

/** "aim 11 / 15". */
export function TargetText({ target, className }: { target: RunupTarget | null; className?: string }) {
  if (!target) return null;
  return (
    <span className={cn("inline-flex items-center gap-1 font-semibold tabular", className)}>
      <Target className="h-3.5 w-3.5 text-accent" aria-hidden />
      aim {target.score} / {target.max}
    </span>
  );
}
