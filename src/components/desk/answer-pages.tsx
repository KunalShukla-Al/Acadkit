import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import type { RenderTask } from "pdfjs-dist";
import { fetchStudyManifest } from "@/api/studyFiles";
import { Skeleton } from "@/components/ui/misc";
import { studyFileQuery } from "@/components/viewer/loaders";
import { pdfEngine } from "@/components/viewer/pdf-engine";
import { sharpRatio } from "@/components/viewer/render-scale";
import { usePin } from "@/hooks/useData";
import { useViewerLinkState } from "@/hooks/useViewerLink";
import type { StudyFile } from "@/lib/studyFiles";
import { viewerHref } from "@/lib/viewer";

/** A worked answer drawn in place: pages `from`–`to` of a solved paper, as wide as the card, each cut off below its last line. A tap opens that page in the viewer, to zoom. */
export function AnswerPages({ path, from, to }: { path: string; from: number; to: number }) {
  const pin = usePin();
  const manifest = useQuery({ queryKey: ["study-files", pin], queryFn: () => fetchStudyManifest(pin), staleTime: 5 * 60_000 });
  const file = manifest.data?.files.find((f) => f.path === path) ?? null;
  if (manifest.isLoading) return <AnswerSkeleton />;
  if (!file) return <Note>This answer's file isn't in your study folder any more.</Note>;
  return <AnswerFile file={file} from={from} to={to} />;
}

function AnswerFile({ file, from, to }: { file: StudyFile; from: number; to: number }) {
  const pin = usePin();
  const blob = useQuery(studyFileQuery(pin, file));
  const holder = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"drawing" | "drawn" | "failed">("drawing");
  const navigate = useNavigate();
  const linkState = useViewerLinkState();
  const zoom = (e: MouseEvent) => {
    const n = Number((e.target as HTMLElement).closest<HTMLElement>("[data-page]")?.dataset.page);
    if (n) navigate(viewerHref(file.path, n), { state: linkState });
  };

  useEffect(() => {
    const el = holder.current;
    if (!blob.data || !el) return;
    let cancelled = false;
    let doc: { destroy(): Promise<void> } | null = null;
    let render: RenderTask | null = null;
    (async () => {
      try {
        const { lib, worker } = await pdfEngine();
        const loading = lib.getDocument({
          data: new Uint8Array(await blob.data.arrayBuffer()),
          worker,
          wasmUrl: new URL(`${import.meta.env.BASE_URL}pdfjs-wasm/`, window.location.origin).href,
        });
        doc = loading;
        const pdf = await loading.promise;
        const width = el.clientWidth;
        for (let n = from; n <= Math.min(to, pdf.numPages) && !cancelled; n++) {
          const page = await pdf.getPage(n);
          const base = page.getViewport({ scale: 1 });
          const ratio = sharpRatio(window.devicePixelRatio, width, base.height / base.width);
          const viewport = page.getViewport({ scale: (width / base.width) * ratio });
          const c = document.createElement("canvas");
          c.width = Math.floor(viewport.width);
          c.height = Math.floor(viewport.height);
          c.className = "block w-full";
          c.setAttribute("aria-label", `Answer, page ${n}`);
          render = page.render({ canvas: c, viewport });
          await render.promise;
          if (cancelled) return free(c);
          // Only as tall as the page's last line: the rest of a page is empty paper.
          const sheet = document.createElement("div");
          sheet.className = "cursor-zoom-in overflow-hidden rounded-xl";
          sheet.dataset.page = String(n);
          sheet.style.height = `${Math.ceil(inkBottom(c) / ratio)}px`;
          sheet.append(c);
          el.append(sheet);
        }
        if (!cancelled) setState("drawn");
      } catch {
        if (!cancelled) setState("failed");
      }
    })();
    return () => {
      cancelled = true;
      render?.cancel();
      for (const c of el.querySelectorAll("canvas")) free(c);
      el.replaceChildren();
      void doc?.destroy();
    };
  }, [blob.data, from, to]);

  if (blob.isError || state === "failed") return <Note>Couldn't draw the answer here. Open it above instead.</Note>;
  return (
    <div className="basis-full space-y-2">
      {(blob.isLoading || state === "drawing") && <AnswerSkeleton />}
      {/* Pages are appended here as they are drawn. */}
      <div ref={holder} onClick={zoom} className="space-y-2" aria-label="Worked answer" role="group" />
      {state === "drawn" && <p className="text-xs font-medium text-muted">Tap a page to zoom in.</p>}
    </div>
  );
}

/** The canvas row just below the last line of ink, with a little margin: rows the colour of the bottom corner count as paper. */
function inkBottom(c: HTMLCanvasElement): number {
  const ctx = c.getContext("2d");
  if (!ctx) return c.height;
  const { width, height } = c;
  const corner = ctx.getImageData(1, height - 2, 1, 1).data;
  const margin = Math.round(height * 0.02);
  const band = 16;
  for (let y = height; y > 0; y -= band) {
    const top = Math.max(0, y - band);
    const rows = ctx.getImageData(0, top, width, y - top).data;
    for (let i = 0; i < rows.length; i += 4) {
      if (Math.abs(rows[i] - corner[0]) + Math.abs(rows[i + 1] - corner[1]) + Math.abs(rows[i + 2] - corner[2]) > 48) {
        return Math.min(height, y + margin);
      }
    }
  }
  return height;
}

/** Safari holds a dropped canvas's memory unless it's zeroed. */
function free(c: HTMLCanvasElement) {
  c.width = 0;
  c.height = 0;
}

function AnswerSkeleton() {
  return <Skeleton className="h-64 w-full basis-full rounded-xl" />;
}

function Note({ children }: { children: ReactNode }) {
  return <p className="basis-full text-xs font-medium text-muted">{children}</p>;
}
