import type { Figure } from "@/gym/trace/kit";

const W = 340;
const H = 236;
const R = 13;
const at = (n: { x: number; y: number }) => ({ x: 16 + (n.x / 100) * (W - 32), y: 14 + (n.y / 100) * (H - 28) });

/** A graph or a game tree, drawn from its nodes and edges. */
export function DrawnFigure({ figure }: { figure: Figure }) {
  const { nodes, edges, directed } = figure;
  const place = new Map(nodes.map((n) => [n.id, at(n)]));
  const said = edges.map((e) => `${e.a.replace("#", "leaf ")} ${directed ? "to" : "and"} ${e.b.replace("#", "leaf ")}${e.note ? `, ${e.note}` : ""}`).join("; ");
  const notes = nodes.filter((n) => n.note).map((n) => `${n.id.replace("#", "leaf ")}: ${n.note}`);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={[`Edges: ${said}`, ...notes].join(". ")} className="mx-auto block w-full max-w-md select-none">
      {directed && (
        <defs>
          <marker id="gym-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M0 0.8 7 4 0 7.2Z" className="fill-muted" />
          </marker>
        </defs>
      )}
      {edges.map((e) => {
        const [a, b] = [place.get(e.a)!, place.get(e.b)!];
        const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const [ux, uy] = [(b.x - a.x) / d, (b.y - a.y) / d];
        return <line key={`${e.a}${e.b}`} x1={a.x + ux * R} y1={a.y + uy * R} x2={b.x - ux * (R + 1)} y2={b.y - uy * (R + 1)} className="stroke-muted" strokeWidth={1.25} markerEnd={directed ? "url(#gym-arrow)" : undefined} />;
      })}
      {edges.map((e) => {
        if (!e.note) return null;
        const [a, b] = [place.get(e.a)!, place.get(e.b)!];
        // Off the middle, so two crossing edges keep their numbers apart.
        const [x, y] = [a.x + (b.x - a.x) * 0.42, a.y + (b.y - a.y) * 0.42];
        return (
          <text key={`${e.a}${e.b}`} x={x} y={y} dy="0.35em" textAnchor="middle" className="fill-ink stroke-surface text-[12px] font-extrabold tabular [paint-order:stroke]" strokeWidth={5} strokeLinejoin="round">
            {e.note}
          </text>
        );
      })}
      {nodes.map((n) => {
        const { x, y } = place.get(n.id)!;
        if (n.box)
          return (
            <g key={n.id}>
              <rect x={x - 14} y={y - 12} width={28} height={20} rx={5} className="fill-surface-2 stroke-border" />
              <text x={x} y={y - 2} dy="0.35em" textAnchor="middle" className="fill-ink text-[12px] font-extrabold tabular">
                {n.note}
              </text>
              <text x={x} y={y + 18} textAnchor="middle" className="fill-muted text-[9px] font-bold">
                {n.id.slice(1)}
              </text>
            </g>
          );
        return (
          <g key={n.id}>
            <circle cx={x} cy={y} r={R} className="fill-surface-2 stroke-ink" strokeWidth={1.25} />
            <text x={x} y={y} dy="0.35em" textAnchor="middle" className="fill-ink text-[12px] font-extrabold">
              {n.id}
            </text>
            {n.note && (
              <text x={x + R + 3} y={y - 9} className="fill-muted stroke-surface text-[10px] font-bold [paint-order:stroke]" strokeWidth={3} strokeLinejoin="round">
                {n.note}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
