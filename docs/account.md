# What export and reset cover

Settings → Data has two buttons that cover the account:

- **Export my data as JSON** runs `exportAllData` (`src/api/account.ts`). The line under it says the study files aren't in it.
- **Reset this account** downloads that export first, then runs `deleteAllData`, which calls `reset_account` (migration 068). Then it clears this device (`clearAccountFromDevice`, `src/lib/accountReset.ts`) and runs `seedAccount`. Its dialog lists what goes and what stays.

This page records what each one reaches, and what a restore brings back. It closes blocker 9 with the all-or-nothing import, and PR slice 5 in [v2.md](v2.md).

As of 14 Dec 2026: migrations through `074`. Policies were read from the live database on 27 Nov, and Money's from migration 074.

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
| `desk_progress` | yes (`desk_progress`) | yes | yes | app (`src/api/desk.ts`) | 065 |
| `syllabus_progress` | yes (`syllabus_ticks`) | yes | yes | app (`src/api/units.ts`) | 034 |
| `active_days` | no: the app may write it but not read it | yes | insert only | app (`src/lib/activity.ts`) | 039 |
| `money_entries`, `money_rules`, `money_upcoming`, `money_subscriptions`, `money_settings` | yes, under the same names (export version 3) | yes | yes | Mac (`scripts/lib/money.mjs`), app (`src/api/money.ts`) | 074 |

### Kept by reset, left out of export

| Table | Why | Created in |
| --- | --- | --- |
| `device_owners` | the sign-in; reset keeps the PIN signed in | 014 |
| `push_subscriptions` | this phone's notifications | 011 |
| `study_chunks` | the search index of the study files, which stay | 030 |
| `error_log`, `sent_notifications` | operational, not the account's data | 009, 011 |

### Reset only

| Table | Why not exported | Created in |
| --- | --- | --- |
| `reading_now` | a moment's handoff from the Mac | 062 |
| `suggestions` | the Mac's offers, rebuilt from the study folder | 026 |
| `study_uploads`, `study_file_deletions` | queues the Mac works through | 033, 032 |
| `feed_tokens` | a secret: the assistant's key ([connector.md](connector.md)) | 047, 082 |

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
| `money-unread.json` | when each ICICI text or email Money couldn't read arrived, never what it said ([money.md](money.md)) |
| `inbox/` | uploads and asks from the phone |

- Only the Mac writes, with the service role. The app may insert and delete under `<pin>/inbox/` and nowhere else (033).
- Export includes no files, and reset deletes none. They mirror the Mac's study folder; both buttons say so.

## On this device

After a reset, `clearAccountFromDevice` removes what sign-out removes: tomorrow's offline downloads, the files opened on this device, the offline pins ([offline.md](offline.md)), the persisted query cache and the record of pending deletes.

The tracker is outside all of this. Its entries never reach Supabase, so the JSON export doesn't include them and a reset doesn't delete them. Its own CSV export, CSV import and "Erase all" cover it, on the device that holds it. With the lock on, its backup is a file sealed with the lock's passkey: Restore opens it with Face ID or Touch ID on any device that has the passkey, and replaces every entry there. Without the lock, the CSV is how its entries move to another device.

## Backup and restore

`src/api/restore.rehearsal.test.ts` rehearses a restore against the local database: `npm run db:rehearse` here, and CI's database job on every change to `supabase/` or `src/api/`. Account A fills every section and downloads its backup. Account B signs up and gets two of the same subjects from the portal, as onboarding gives them. Then B restores the file with every option on, and the two exports are compared section by section.

| Section | Import option | What B has afterwards |
| --- | --- | --- |
| Subjects | Subjects & timetable | A subject B lacked arrives whole. One B had keeps B's name, colour and credits, and takes the backup's marks plan, target grade, medical leave, internal-only flag, short name and faculty wherever B's copy has none. |
| Timetable | Subjects & timetable | The backup's, in place of B's |
| Attendance, marks | Attendance & marks | The backup's rows, merged: a class or component B already has keeps B's. Each mark keeps the date it came in. |
| Portal totals | Attendance & marks | The backup's, where newer than B's |
| Portal history, forecasts | Attendance & marks | The same rows. History rows are marked `restore`. |
| Deadlines | Deadlines | The backup's, in place of B's, each with the file it was read from |
| Past semesters | Past semesters | The backup's, except a name B already has |
| Holidays, semester dates | Holidays & semester dates | The backup's |
| Money | Money | The backup's entries, rules, upcoming payments and subscriptions, merged: a row B already has keeps B's. A credit still settles its payment. Settings arrive only if B has none |
| Day-plan, Desk and syllabus progress | Study progress | The backup's, merged: an item B has keeps B's state |
| Other settings | none | B's own. Name, semester, target SGPA, minimum attendance and theme come from onboarding and Settings. |
| Active days | none | Not in the backup: the app can't read them |
| Study files | none | Not in the backup (below) |

Restoring the same backup a second time changes nothing.

A backup holds no study files. They live in the Mac's study folder, and the bucket mirrors it under `<pin>/`. A second account's folder stays empty, which the rehearsal checks. Its files come from the Mac: set `STUDY_PIN` in the Mac's `.env.local` to the new PIN, and the next sync uploads the folder and indexes it for search.

## What to know

- Wrapped's new-semester clear (`clearAcademicData`) is narrower by design. When the folder moves on, the Mac's `clearOldSupabase` (`scripts/lib/semester.mjs`) removes the histories, the queues and their inbox copies, suggestions, syllabus ticks for courses that are gone, and stale chunks.
