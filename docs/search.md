# Search inside files

Study's search box matches file names as I type. Enter searches inside the files by meaning: the
query is embedded with gte-small, and the nearest passages come back grouped by file, best first.

| Part | Where |
|---|---|
| Reading, cutting and embedding the folder | The Mac's sync (`scripts/study-index/index.mjs`) |
| Passages and their vectors | `study_chunks` (migration 030), one row per passage, RLS by PIN |
| Embedding a query, finding passages | The `study-search` edge function → `match_study_chunks` |
| Grouping passages by file | `groupHits` (`src/lib/studyFiles.ts`) |

## Measuring it

`npm run search:eval` scores search on labelled queries (`eval/search-queries.tsv`) against a local
copy of the index. It uses the sync's own indexer and the app's own grouping, so the numbers are
what the phone shows. EVAL.md records them.

```
STUDY_DIR=~/Downloads/SRM_Sem4 npm run search:eval -- index   # once, and after the folder changes
STUDY_DIR=~/Downloads/SRM_Sem4 npm run search:eval            # score
```
