import { Link } from "react-router-dom";
import type { Subject } from "@acadkit/core/types";
import { useMorphLink } from "@/hooks/useMorphLink";
import { cn } from "@/lib/utils";

/**
 * A class's subject name, opening the subject's page. With `stretch` the link
 * covers its row (the nearest positioned box), so a tap anywhere on the row
 * opens it and the row shows the keyboard focus. Without a subject it's plain
 * text. Opening it, the name travels into the subject page's title. The row
 * gives the press (PRESS_ROW), so the name itself carries no underline.
 */
export function SubjectLink({ subject, stretch = false, className }: { subject: Subject | null | undefined; stretch?: boolean; className?: string }) {
  const morph = useMorphLink("subject-title");
  if (!subject) return <span className={className}>Unknown subject</span>;
  return (
    <Link
      to={`/subject/${subject.code}`}
      onClick={morph}
      className={cn(
        stretch && "outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-accent",
        className
      )}
    >
      {subject.name}
    </Link>
  );
}
