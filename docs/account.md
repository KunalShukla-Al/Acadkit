# What export and reset cover

Settings → Data has two buttons that cover the account:

- **Export my data as JSON** runs `exportAllData` (`src/api/account.ts`). The line under it says the study files aren't in it.
- **Reset this account** downloads that export first, then runs `deleteAllData`, which calls `reset_account` (migration 068). Then it clears this device (`clearAccountFromDevice`, `src/lib/accountReset.ts`) and runs `seedAccount`. Its dialog lists what goes and what stays.

This page records what each one reaches. It closes blocker 9 with the all-or-nothing import, and PR slice 5 in [v2.md](v2.md).

As of 1 Dec 2026: migrations through `068`. Policies were read from the live database on 27 Nov.

## Tables

Every table is keyed by `device_id` (the PIN). "App may delete" is the signed-in user's RLS delete right. `reset_account` doesn't need it: it runs as the table owner, for a PIN the caller owns.

### The account's data

| Table | Export | Reset | App may delete | Written by | Created in |
| --- | --- | --- | --- | --- | --- |
| `settings` | yes | yes | yes | app | 001 |
| `subjects` | yes | yes | yes | app, Mac sync | 001 |
| `timetable_slots` | yes | yes | yes | app | 001 |
| `attendance` | yes | yes | yes | app, Mac sync | 001 |
| `marks` | yes | yes | yes | app | 001 |
| `deadlines` | yes | yes | yes | app, Mac sync | 001 |
| `semester_archives` | yes | yes | yes | app | 010 |
| `portal_snapshots` | yes | yes | yes | Mac sync, screenshots | 012 |
| `portal_snapshot_history` | yes | yes | only `source = 'screenshot'` rows (059) | Mac sync | 029 |
| `forecast_log` | yes | yes | no delete policy | app | 029 |
| `plan_ticks` | yes (`plan_ticks`) | yes | yes | app (`src/api/runup.ts`) | 043 |
| `desk_progress` | yes (`desk_progress`) | yes | yes | app (`src/api/desk.ts`), Mac (`scripts/desk-bridge.mjs`) | 065 |
| `syllabus_progress` | yes (`syllabus_ticks`) | yes | yes | app (`src/api/units.ts`) | 034 |
| `active_days` | no: the app may write it but not read it | yes | insert only | app (`src/lib/activity.ts`) | 039 |

### Kept by reset, left out of export

| Table | Why | Created in |
| --- | --- | --- |
| `device_owners` | the sign-in; reset keeps the PIN signed in | 014 |
| `push_subscriptions` | this phone's notifications | 011 |
| `study_chunks` | the search index of the study files, which stay | 030 |
| `error_log`, `sent_notifications` | operational, not the account's data | 009, 011 |
| `mytube_sync` | keyed by the signed-in user, not a PIN | 067 |

### Reset only

| Table | Why not exported | Created in |
| --- | --- | --- |
| `reading_now` | a moment's handoff from the Mac | 062 |
| `suggestions` | the Mac's offers, rebuilt from the study folder | 026 |
| `study_uploads`, `study_file_deletions` | queues the Mac works through | 033, 032 |
| `feed_tokens` | a secret | 047 |

### Unused since PR #49

No code reads or writes these. They remain from removed features: Autopilot, the lecture recorder, flashcards and Siri.

| Table | Rows (27 Nov) | Created in |
| --- | --- | --- |
| `autopilot_actions` | 1 | 053 |
| `card_reviews` | 0 | 045 |
| `siri_marks` | 0 | 051 |
| `lectures`, `lecture_moments` | 0 | 061 |

## Storage

Bucket `study-files` (025), one folder per PIN.

| Path under `<pin>/` | Holds |
| --- | --- |
| `blobs/` | every study file |
| `manifest.json` | the file list the app reads |
| `units.json`, `syllabi.json`, `curriculum.json`, `prereqs.json`, `prep.json`, `quiz.json` | course data the Mac builds |
| `jobs.json`, `heartbeat.json`, `night-shift.json`, `storage.json`, `semester-switch.json` | Mac status |
| `inbox/` | uploads and asks from the phone |

- Only the Mac writes, with the service role. The app may insert and delete under `<pin>/inbox/` and nowhere else (033).
- Export includes no files, and reset deletes none. They mirror the Mac's study folder; both buttons say so.

## On this device

After a reset, `clearAccountFromDevice` removes what sign-out removes: tomorrow's offline downloads, the files opened on this device, the persisted query cache and the record of pending deletes.

## What to know

- The Mac's own Desk app keeps its progress in its own store. `scripts/desk-bridge.mjs` sends it back at the next sync, so a reset Desk refills from the Mac unless the Mac app is reset too.
- Import restores the sections it always has. It doesn't yet restore the three progress sections export now writes (version 2); the backup-and-restore rehearsal (3 Dec) covers them.
- Wrapped's new-semester clear (`clearAcademicData`) is narrower by design. When the folder moves on, the Mac's `clearOldSupabase` (`scripts/lib/semester.mjs`) removes the histories, the queues and their inbox copies, suggestions, syllabus ticks for courses that are gone, and stale chunks.
