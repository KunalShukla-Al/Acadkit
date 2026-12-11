# Search inside files

Study's search box matches file names as I type. Enter searches inside the files by meaning: the
query is embedded with gte-small, and the nearest passages come back grouped by file, best first.

| Part | Where |
|---|---|
| Reading, cutting and embedding the folder | The Mac's sync (`scripts/study-index/index.mjs`) |
| Passages and their vectors | `study_chunks` (migration 030), one row per passage, RLS by PIN |
| Embedding a query, finding passages | The `study-search` edge function → `match_study_chunks` |
| Grouping passages by file | `groupHits` (`src/lib/studyFiles.ts`) |
| Exact terms: codes, names, words | `search_study_chunks` (migration 072), Postgres full-text search, RLS by PIN |

## What search can read

Each index run writes `<pin>/search-index.json` (`scripts/study-index/coverage.mjs`): the files with
passages, and the files without and why. Under every search's results, Study says how many files
search read, and lists the rest in a sheet, so a question with no answer in the folder reads
differently from one whose answer sits in a file search never read.

| Reason | Meaning | What helps |
|---|---|---|
| No readable text | The Mac found nothing to read, even with OCR | A better scan, or a typed copy |
| Not read yet | Added since the last index run reached it | The next sync |
| Couldn't be indexed | The database refused its passages | The sync log names the error |
| Took too long, or wouldn't open | Reading it passed 10 minutes, or the reader gave up | Tried again a week later |
| A kind of file search can't read | A zip, a spreadsheet, a video | Nothing: open it to look |

Long files read in part show in the same sheet, under their own heading. They are searched, but not
on every page.

A sync before this report existed leaves Study without it. Search then says only that nothing matched.

## Long files

Every file's work is bounded, and the same file always gives the same passages.

| Limit | Value | Past it |
|---|---|---|
| Passages per file | 400 | Passages grow to 1,800 characters, then every k-th is kept, spread over the whole file (`fitPassages`) |
| Pages read with OCR | 400 | The scanned pages read are spread over the whole document (`extract-text.swift`) |
| Reading one file | 10 minutes | The file is reported, and tried again a week later (`text.mjs`) |

A long PDF indexed when only its first 400 passages were kept is re-cut once on the next sync, so its
later chapters join the index without a full reindex.

## Measuring it

`npm run search:eval` scores search on labelled queries (`eval/search-queries.tsv`) against a local
copy of the index. It uses the sync's own indexer and the app's own grouping, so the numbers are
what the phone shows. EVAL.md records them.

```
STUDY_DIR=~/Downloads/SRM_Sem4 npm run search:eval -- index   # once, and after the folder changes
STUDY_DIR=~/Downloads/SRM_Sem4 npm run search:eval            # score
```
