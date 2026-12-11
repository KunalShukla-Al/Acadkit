/** The labelled queries (eval/search-queries.tsv), and how a ranked list of files scores against them. */

/** `path`, `path#4` or `path#4-6`: a file, or pages of it, that answer a query. */
export function parseLabel(label) {
  const m = /^(.*?)(?:#(\d+)(?:-(\d+))?)?$/.exec(label.trim());
  const [, path, from, to] = m;
  if (!from) return { path, pages: null };
  const pages = new Set();
  for (let p = Number(from); p <= Number(to ?? from); p++) pages.add(p);
  return { path, pages };
}

/**
 * The queries, one per line after the header: id, split (dev or held-out), kind (concept, exact
 * or absent), query, and the labels that answer it, `;`-separated (none for an absent answer).
 */
export function readQueries(tsv) {
  const [header, ...lines] = tsv.split("\n").filter((l) => l.trim() && !l.startsWith("#"));
  const cols = header.split("\t");
  const at = (name) => {
    const i = cols.indexOf(name);
    if (i < 0) throw new Error(`eval/search-queries.tsv has no ${name} column`);
    return i;
  };
  const [id, split, kind, query, relevant] = ["id", "split", "kind", "query", "relevant"].map(at);
  return lines.map((line, n) => {
    const c = line.split("\t");
    const q = {
      id: c[id],
      split: c[split],
      kind: c[kind],
      query: c[query],
      relevant: (c[relevant] ?? "").split(";").filter((s) => s.trim()).map(parseLabel),
    };
    if (!["dev", "held-out"].includes(q.split)) throw new Error(`line ${n + 2}: split must be dev or held-out`);
    if ((q.kind === "absent") !== (q.relevant.length === 0)) throw new Error(`line ${n + 2}: only an absent query has no labels`);
    return q;
  });
}

/**
 * Where the answer came in `ranked` (files best first, each `{ key, page }` with the page its best
 * passage is on): `rank`, the first file that answers, and `pageRank`, the first that also opens
 * at a labelled page. Both 1-based, or null when it isn't there. `relevant` is `{ key, pages }`.
 */
export function scoreQuery(ranked, relevant) {
  let rank = null;
  let pageRank = null;
  ranked.forEach((r, i) => {
    const label = relevant.find((l) => l.key === r.key);
    if (!label) return;
    rank ??= i + 1;
    if (!label.pages || label.pages.has(r.page)) pageRank ??= i + 1;
  });
  return { rank, pageRank };
}

const share = (n, of) => (of ? n / of : null);
const quantile = (xs, q) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};

/**
 * The best single similarity bar between queries with an answer and those without: below it, the
 * app would say "nothing in your files". `accuracy` is the share of all queries it gets right.
 */
export function bestBar(answered, absent) {
  const all = [...answered.map((s) => ({ s, has: true })), ...absent.map((s) => ({ s, has: false }))];
  if (!answered.length || !absent.length) return null;
  let best = { bar: 0, accuracy: share(answered.length, all.length) };
  for (const { s: bar } of all) {
    const right = all.filter((x) => (x.s >= bar) === x.has).length / all.length;
    if (right > best.accuracy) best = { bar, accuracy: right };
  }
  return best;
}

/**
 * The numbers EVAL.md records for one split: for answerable queries, the share answered by the
 * first file, the first 3 and the first 5, the share opening at a labelled page within 5, and the
 * mean reciprocal rank; for absent ones, how often anything is shown; how often each kind is
 * marked as not close (`close`: the best passage reaches CLOSE_MATCH); latency at the median and
 * 95th percentile.
 */
export function summarize(results) {
  const answerable = results.filter((r) => r.kind !== "absent");
  const absent = results.filter((r) => r.kind === "absent");
  const within = (k, key = "rank") => share(answerable.filter((r) => r[key] != null && r[key] <= k).length, answerable.length);
  const ms = results.map((r) => r.ms);
  return {
    queries: answerable.length,
    absent: absent.length,
    hit1: within(1),
    hit3: within(3),
    hit5: within(5),
    page5: within(5, "pageRank"),
    mrr: share(answerable.reduce((sum, r) => sum + (r.rank ? 1 / r.rank : 0), 0), answerable.length),
    absentShown: share(absent.filter((r) => r.shown > 0).length, absent.length),
    // The app marks results whose best passage is under CLOSE_MATCH as not close.
    absentMarked: share(absent.filter((r) => r.shown === 0 || !r.close).length, absent.length),
    answeredMarked: share(answerable.filter((r) => !r.close).length, answerable.length),
    bar: bestBar(answerable.map((r) => r.top), absent.map((r) => r.top)),
    p50: quantile(ms, 0.5),
    p95: quantile(ms, 0.95),
  };
}
