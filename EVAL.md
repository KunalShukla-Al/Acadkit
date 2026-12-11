# Evaluations

How well the parts of AcadKit that run a model do, each measured against answers I know.

## Everything connected: links by meaning

100 links by meaning, drawn at random from my Sem 3 folder's links at bars of 0.23 to 0.26 (`npm run connected:judge`)
and judged on 19 Oct 2026: right when the linked item covers the concept the other is about, not just the same unit, so that
following the link helps with what you were reading. The verdicts are in `eval/connected-links.tsv`. They were judged by
Claude, the assistant that built this, reading both items' text, not by me; a spot check of my own is still to do.

| | Links | Right | Precision | 95% interval |
| --- | --- | --- | --- | --- |
| All | 100 | 65 | 65% | 55–74% |
| Question and slide | 40 | 25 | 63% | 47–76% |
| Question and page of notes | 30 | 22 | 73% | 56–86% |
| Page of notes and slide | 30 | 18 | 60% | 42–75% |

### By how alike they are (centered)

| | Links | Right | Precision | 95% interval |
| --- | --- | --- | --- | --- |
| under 0.30 | 13 | 3 | 23% | 8–50% |
| 0.30 to 0.40 | 20 | 7 | 35% | 18–57% |
| 0.40 and over | 67 | 55 | 82% | 71–89% |

- From this check, every link by meaning needs 0.40 (`BARS` in `scripts/lib/links.mjs`). The 82% at that bar is measured on the
  same links that chose it, so a fresh sample will likely come out a little lower.
- Most wrong links share a unit but not the concept (a B-tree deletion for an AVL deletion), and some are slides with
  nothing to say: a deck's title, a syllabus's book list, handwriting the OCR couldn't read.

## Everything connected: the links the app shows

100 more links by meaning, drawn at random from the links the app shows now (every pair at 0.40, at most two
of each kind under an item), none of them among the 100 above, and judged the same way on 21 Oct 2026. The verdicts are in
`eval/connected-links-fresh.tsv`, judged by Claude as well.

| | Links | Right | Precision | 95% interval |
| --- | --- | --- | --- | --- |
| All | 100 | 73 | 73% | 64–81% |
| Question and slide | 40 | 27 | 68% | 52–80% |
| Question and page of notes | 30 | 24 | 80% | 63–90% |
| Page of notes and slide | 30 | 22 | 73% | 56–86% |

- This is the precision to expect in the app: 73%, against 82% for the links over 0.40 in the sample
  that chose the bar.
- The wrong ones are mostly a neighbouring idea in the same unit (the schedulers for the dispatcher, a weighted graph
  for a complete one) or another method of the same kind (the full Fourier transform for a sine transform, optimal page
  replacement for LRU). A few are pages with nothing of their own: a list of headings, a page of links.

## Search: the labelled queries

77 queries over my Sem 4 folder (`eval/search-queries.tsv`), labelled on 11 Dec 2026: 65 with an answer
in the folder, across all eight courses, and 12 without one. A third are held out (`held-out`), so a change
tuned on the rest can be checked on queries it never saw. Half are questions in my own words (`concept`),
half the term or name I'd type (`exact`).

- **Labels.** A label is a file that explains the answer, with its pages. Syllabi, prediction sheets,
  question-only papers and contents pages don't count. Candidates came from the folder's text, then were
  pooled: every result the baseline ranked above the first labelled file was read and judged, and 14 pages
  were added. Claude, the assistant that built this, labelled and judged them; a spot check of my own is
  still to do.
- **Scoring.** `npm run search:eval` indexes the folder into the local database with the sync's own
  indexer and ranks files with the app's own grouping (`scripts/search-eval/`). A query is answered at
  rank k when a labelled file is the k-th file shown.

### Baseline: search by meaning (11 Dec 2026)

| | Queries | First file | Top 5 | Opens at the page, top 5 | MRR |
| --- | --- | --- | --- | --- | --- |
| Dev | 44 | 84% (71–92%) | 95% (85–99%) | 80% (65–89%) | 0.88 |
| Held out | 21 | 90% (71–97%) | 100% (85–100%) | 90% (71–97%) | 0.95 |
| All | 65 | 86% (76–93%) | 97% (89–99%) | 83% (72–90%) | 0.90 |

- **Exact terms are the weak spot.** Questions in my words come first 33 times in 34; terms and names
  23 in 31. "Dijkstra shortest path" ranks AI papers that mention Dijkstra in passing above the DAA notes,
  and "SQL GROUP BY with HAVING" ranks pages about joins first.
- **Thin courses miss.** COA has solved papers and no notes, and "Booth multiplication" and "DMA
  transfer" bring no COA file into the top 5.
- **An absent answer still shows results.** All 12 queries with no answer return files. Their best
  passages score 0.79 to 0.87, against 0.82 and up for real answers, so no bar separates them cleanly:
  the best one (0.851) is right for 95% of queries, measured on the queries that chose it.
- **Latency** is 6 ms at the median and 14 ms at the 95th percentile on this Mac: embedding the query
  with the Mac's copy of gte-small, then `match_study_chunks` in the local database. The phone's search
  adds the edge function's own embedding and the network, which this doesn't measure.
- Per-query results are in `eval/search-baseline.tsv`.

### Exact terms alone (19 Dec 2026)

`search_study_chunks` (migration 072) ranks passages by the query's words, with those that hold every
word first. On its own it trails search by meaning, but it misses different queries.

| | Queries | First file | Top 5 | MRR |
| --- | --- | --- | --- | --- |
| By meaning | 65 | 86% | 97% | 0.90 |
| By exact terms | 65 | 68% | 92% | 0.78 |

- Of the 9 queries search by meaning doesn't answer first, exact terms answer 4 first ("PEAS
  description of an agent", "SQL GROUP BY with HAVING", "Booth multiplication", "DMA transfer"), and the
  last two by meaning never reached the top 5.
- Questions in my own words are where it falls short: 23 first in 34, against 33 by meaning.
- It searches in 6 ms at the median, with no embedding.

### Hybrid ranking: rejected (20 Dec 2026)

Search by meaning and by exact terms, fused by rank (`scripts/search-eval/fuse.ts`): each list adds
weight / (k + rank) for a passage it holds. Tuned on the dev queries only, then checked once on the
held-out ones. It would ship only if held-out MRR beat search by meaning with the top 5 kept at 100%.

| Dev (44) | First file | Top 5 | MRR |
| --- | --- | --- | --- |
| By meaning | 84% | 95% | 0.88 |
| Fused, every passage votes (best: k 10, terms ×0.5) | 80% | 95% | 0.87 |
| Fused, only passages with every word vote (k 10, terms ×0.5) | 89% | 93% | 0.91 |

| Held out (21) | First file | Top 5 | MRR | Latency, p50 / p95 |
| --- | --- | --- | --- | --- |
| By meaning | 90% | 100% | 0.95 | 8 / 14 ms |
| Fused, the dev's best | 90% | 100% | 0.94 | 12 / 35 ms |

- **Rejected.** On queries it was never tuned on, the fusion answers no more first and ranks a
  little lower, for half again the latency. Search in the app stays by meaning.
- Letting every passage vote drags the wrong files up: exact terms match common words in long
  questions. Only passages with every word are safe to fuse, and even they only moved the dev queries.
- `search_study_chunks` stays in the database. It finds what meaning misses on terms (Booth, DMA), so
  a scope that asks for exact terms is the better use of it than a blend.

### Final: what ships (22 Dec 2026)

Search by meaning, as the app ranks it, with the scope and the close-match line added since the
baseline. Per-query results are in `eval/search-final.tsv`.

| | Queries | First file | Top 5 | Opens at the page, top 5 | MRR | Latency, p50 / p95 |
| --- | --- | --- | --- | --- | --- | --- |
| Dev | 44 | 84% | 95% | 80% | 0.88 | 7 / 12 ms |
| Held out | 21 | 90% | 100% | 90% | 0.95 | 7 / 13 ms |
| All | 65 | 86% | 97% | 83% | 0.90 | 7 / 13 ms |

**No close match.** The line under 0.847 was set on the dev queries, then checked once on the
held-out ones.

| | Absent answers marked | Real answers marked |
| --- | --- | --- |
| Dev (8 absent, 44 real) | 5 of 8 | 1 of 44 |
| Held out (4 absent, 21 real) | 4 of 4 | 0 of 21 |

- Results still show under the line, so a real answer marked by mistake is still on screen. The one
  real query it marks ("properties every transaction must guarantee", best passage 0.831) has no
  labelled file among its results either, so the line is right that nothing shown matches.
- Four held-out absent answers is a small check: its 95% interval runs from 51% to 100%.
- The phone embeds queries with the edge function's gte-small, not the Mac's copy. Whether the line
  sits the same there is a device check (docs/device-checks.md).

**Within a course** (`--method course`): every answerable query, searched within the course of its
first label, as a subject page searches.

| | First file | Top 5 | MRR | Nothing shown |
| --- | --- | --- | --- | --- |
| The global 24, kept to the course (before 21 Dec) | 88% | 97% | 0.91 | 2 of 65 |
| Ranked within the course (073) | 91% | 100% | 0.94 | 0 of 65 |

- The two the old way showed nothing for ("Booth multiplication", "properties every transaction
  must guarantee") had no passage of their course in the global 24. Ranked within the course, both
  come first.
- Ranking the course exactly, without the index, costs about 2 ms at the median.

**Abuse cases**, tested rather than measured: a signed-out search, another account's PIN and a body
over 64 KB are refused before any embedding (`handler.test.ts`); every search function returns
nothing for another account's PIN (pgTAP); passages of a file no longer in the folder never show
(`groupHits`); a file added since the last index run is named as not read yet (`searchCoverage`).
