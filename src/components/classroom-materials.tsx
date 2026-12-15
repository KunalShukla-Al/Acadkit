import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ExternalLink, X } from "lucide-react";
import { fetchClassroomPosts, hideClassroomPost, type ClassroomPost } from "@/api/classroom";
import { useDialog } from "@/hooks/useDialog";
import { useAppStore } from "@/store/app";

/** How many show before "Show all". */
const FIRST = 5;

const posted = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

/** A subject's materials from Classroom, newest first, each a link into Classroom (on an iPhone, the Classroom app). */
export function ClassroomMaterials({ code }: { code: string }) {
  const pin = useAppStore((s) => s.pin)!;
  const qc = useQueryClient();
  const { confirm } = useDialog();
  const [all, setAll] = useState(false);
  const { data } = useQuery({ queryKey: ["classroom", pin], queryFn: () => fetchClassroomPosts(pin), staleTime: 5 * 60_000 });
  const hide = useMutation({
    mutationFn: (post: ClassroomPost) => hideClassroomPost(post.id),
    onSuccess: (_, post) => {
      qc.setQueryData<ClassroomPost[]>(["classroom", pin], (rows) => rows?.filter((r) => r.id !== post.id));
      toast.success(`Hid ${post.title}`);
    },
    onError: () => toast.error("Couldn't hide it. Try again."),
  });

  const posts = (data ?? []).filter((p) => p.subject_code?.toUpperCase() === code.toUpperCase());
  if (posts.length === 0) return null;
  const shown = all ? posts : posts.slice(0, FIRST);

  return (
    <section aria-label="From Classroom" className="space-y-2">
      <p className="px-1 eyebrow text-muted">From Classroom</p>
      <ul className="card divide-y overflow-hidden p-0">
        {shown.map((p) => (
          <li key={p.id} className="flex items-center gap-1 pr-1.5">
            {p.link ? (
              <a href={p.link} target="_blank" rel="noreferrer" className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3 hover:bg-surface-2/60">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold">{p.title}</span>
                  <span className="text-xs text-muted">{posted(p.posted_at)}</span>
                </span>
                <ExternalLink aria-hidden className="h-4 w-4 shrink-0 text-muted" />
              </a>
            ) : (
              <span className="min-w-0 flex-1 px-4 py-3">
                <span className="block truncate text-sm font-bold">{p.title}</span>
                <span className="text-xs text-muted">{posted(p.posted_at)}</span>
              </span>
            )}
            <button
              type="button"
              aria-label={`Hide ${p.title}`}
              disabled={hide.isPending}
              onClick={async () => {
                const ok = await confirm({ title: `Hide ${p.title}?`, body: "It stays in Classroom; it won't come back here.", confirmLabel: "Hide" });
                if (ok) hide.mutate(p);
              }}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface-2 hover:text-ink"
            >
              <X className="h-4 w-4" />
            </button>
          </li>
        ))}
      </ul>
      {posts.length > FIRST && (
        <button type="button" onClick={() => setAll(!all)} className="px-1 text-xs font-semibold text-muted underline-offset-4 hover:text-ink hover:underline">
          {all ? "Show fewer" : `Show all ${posts.length}`}
        </button>
      )}
    </section>
  );
}
