import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { ArrowRight, BookOpen, File, Search, RefreshCw, type LucideIcon } from "lucide-react";
import { askMacToSync } from "@/api/studyFiles";
import { usePin, useSubjects } from "@/hooks/useData";
import { useStudyManifest } from "@/hooks/useStudyManifest";
import { jumpGroups, type JumpGroup, type JumpItem } from "@/lib/commandJump";
import { cn } from "@/lib/utils";

const ICONS: Record<JumpGroup["name"], LucideIcon> = { Pages: ArrowRight, Subjects: BookOpen, Files: File, Actions: RefreshCw };
const ACTION_ICONS: Record<NonNullable<JumpItem["action"]>, LucideIcon> = { sync: RefreshCw, search: Search };

/**
 * ⌘K: type to jump to a page, a subject or a file, or to sync the Mac or search inside files.
 * ↑/↓ choose, Enter opens, Esc closes and gives focus back. Keyboard first, for the Mac; the phone
 * keeps its tabs and has no way in.
 */
export default function CommandJump({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const pin = usePin();
  const { data: subjects } = useSubjects();
  const { files } = useStudyManifest();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();
  const back = useRef<Element | null>(document.activeElement);

  const groups = useMemo(() => jumpGroups(query, subjects ?? [], files), [query, subjects, files]);
  const items = groups.flatMap((g) => g.items);
  const current = Math.min(active, items.length - 1);

  useEffect(() => {
    document.getElementById(`${listId}-${current}`)?.scrollIntoView({ block: "nearest" });
  }, [listId, current]);

  // Closed without going anywhere: focus goes back where it was.
  function dismiss() {
    onClose();
    (back.current as HTMLElement | null)?.focus?.();
  }

  function run(item: JumpItem) {
    onClose();
    if (item.to) navigate(item.to);
    else if (item.action === "search") navigate(`/study?${new URLSearchParams({ q: query.trim() })}`);
    else if (item.action === "sync")
      askMacToSync(pin).then(
        () => toast.success("Asked your Mac to sync."),
        () => toast.error("Couldn't reach your Mac. Try again in a moment.")
      );
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((current + step + items.length) % Math.max(items.length, 1));
    } else if (e.key === "Enter" && items[current]) {
      e.preventDefault();
      run(items[current]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      dismiss();
    }
  }

  let n = -1;
  return createPortal(
    <div className="fixed inset-0 z-70 flex items-start justify-center bg-black/30 px-4 pt-[12vh]" onMouseDown={dismiss}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Jump to"
        className="w-full max-w-xl overflow-hidden rounded-2xl border bg-surface shadow-lg"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b px-4">
          <Search className="h-4 w-4 shrink-0 text-muted" />
          <input
            autoFocus
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={items.length ? `${listId}-${current}` : undefined}
            aria-label="Jump to a page, subject or file"
            placeholder="Jump to a page, subject or file"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            className="h-12 min-w-0 flex-1 bg-transparent text-sm font-semibold outline-none placeholder:text-muted"
          />
          <kbd className="shrink-0 rounded-md bg-surface-2 px-1.5 py-0.5 text-[11px] font-bold text-muted">esc</kbd>
        </div>
        <div id={listId} role="listbox" aria-label="Results" className="max-h-[60vh] overflow-y-auto p-2">
          {groups.map((g) => (
            <div key={g.name} role="group" aria-label={g.name} className="py-1">
              <p className="px-2 pb-1 text-[11px] font-bold uppercase tracking-widest text-muted" aria-hidden>
                {g.name}
              </p>
              {g.items.map((item) => {
                const i = ++n;
                const Icon = item.action ? ACTION_ICONS[item.action] : ICONS[g.name];
                return (
                  <div
                    key={item.id}
                    id={`${listId}-${i}`}
                    role="option"
                    aria-selected={i === current}
                    onMouseMove={() => i !== current && setActive(i)}
                    onClick={() => run(item)}
                    className={cn(
                      "flex cursor-pointer items-center gap-3 rounded-xl px-2 py-2 text-sm font-semibold",
                      i === current ? "bg-accent/10 text-ink" : "text-ink/90"
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0 text-muted" />
                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                    {item.hint && <span className="shrink-0 truncate text-xs font-medium text-muted">{item.hint}</span>}
                  </div>
                );
              })}
            </div>
          ))}
          {items.length === 0 && <p className="px-2 py-6 text-center text-sm font-medium text-muted">Nothing goes by that name.</p>}
        </div>
      </div>
    </div>,
    document.body
  );
}
