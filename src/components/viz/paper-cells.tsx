import { cn } from "@/lib/utils";

/** One cell per past paper, lit for each that asked the topic. Decorative: the row's text says the count. */
export function PaperCells({ seen, of }: { seen: number; of: number }) {
  return (
    <span aria-hidden className="my-1.5 flex flex-wrap gap-1">
      {Array.from({ length: of }, (_, i) => (
        <span key={i} className={cn("h-2.5 rounded-[3px]", of > 10 ? "w-2.5" : "w-4", i < seen ? "bg-brand" : "bg-ink/15")} />
      ))}
    </span>
  );
}
