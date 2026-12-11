// Search by meaning and by exact terms as one list: the hybrid the evaluation compares (EVAL.md).
// Not in the app: on the held-out queries it didn't beat search by meaning alone.

export interface Passage {
  file_key: string;
  chunk_index: number;
  page: number | null;
  content: string;
}

export interface FusedPassage extends Passage {
  /** Cosine similarity to the query, or null when only exact terms found it. */
  similarity: number | null;
  /** What the list is ordered by. */
  score: number;
}

/**
 * Reciprocal rank fusion: each list adds weight / (k + rank) for a passage it holds, so one near
 * the top of either list rises, and one near the top of both rises most. Ranks, not scores, so
 * a cosine and a text rank never need to share a scale.
 */
export function fuseHits(
  byMeaning: (Passage & { similarity: number })[],
  byTerms: Passage[],
  { k = 60, termWeight = 1, limit = 24 }: { k?: number; termWeight?: number; limit?: number } = {}
): FusedPassage[] {
  const fused = new Map<string, FusedPassage>();
  const add = (p: Passage, rank: number, weight: number, similarity: number | null) => {
    const id = `${p.file_key}#${p.chunk_index}`;
    const seen = fused.get(id);
    const share = weight / (k + rank);
    if (seen) {
      seen.score += share;
      seen.similarity ??= similarity;
    } else {
      fused.set(id, { file_key: p.file_key, chunk_index: p.chunk_index, page: p.page, content: p.content, similarity, score: share });
    }
  };
  byMeaning.forEach((p, i) => add(p, i + 1, 1, p.similarity));
  byTerms.forEach((p, i) => add(p, i + 1, termWeight, null));
  return [...fused.values()].sort((a, b) => b.score - a.score).slice(0, limit);
}
