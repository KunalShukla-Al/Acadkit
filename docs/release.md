# Releasing 2.0

Tag `v2.0.0` on 1 January 2027 only if the 31 December release candidate passes
([v2.md](v2.md)). A failed trust or safety check moves the date. A failed device check removes
that candidate instead.

## Before 30 Dec

Done on 11 Dec:

- #119 (12–22 Dec) and #120 (23–29 Dec) are merged, squashed.
- #119's Deploy applied migrations 070–073 and redeployed `study-search` (version 23). All four
  new database functions exist in production. #120 touched no database files.
- `~/Acadkit` is on main, with the Mac agents reinstalled from it.

Still to do:

1. Allow the WebKit download for the Safari runs: `npx playwright install webkit`.
2. Run the device checks in [device-checks.md](device-checks.md) and fill in their results.

## 30 Dec: rehearse without deploying

| Rehearsal | Command | Passing |
| --- | --- | --- |
| Migrations from empty | `npm run db:reset`, then `npm run db:test` | Every migration applies to a blank local database; pgTAP passes |
| Migrations against production | The plan job of the next Deploy run (`db push --dry-run`) | Nothing pending once #119's Deploy has run |
| Backup and restore | `npm run db:rehearse` | 9 of 9 |
| Functions | `npm test` (handlers), then one search on the phone | Tests pass; the search answers with sources |
| Mac agent | `npm run mac:check` | "The install would load cleanly"; each agent installed from `~/Acadkit`, otherwise unchanged |
| Safari | `npm run test:iphone`, `npm run test:mac` | Pass, or each failure is a tracked blocker |
| Earlier failures | Rerun each spec that failed on 29 Dec | Pass |

`db:reset` replaces the local database, including the search eval's index under PIN 0000.
Rebuild that index before running `search:eval` again.

## 31 Dec: release-candidate evidence

| Item | How to confirm | Result |
| --- | --- | --- |
| Website | The production site's Settings footer reads `AcadKit <version> · <commit>` for main's head | |
| Database | The Supabase project's migration list ends at 073 | |
| Functions | `study-search` was deployed after #119 merged | |
| Mac agent | `launchctl print gui/$(id -u)/com.acadkit.studysync` shows it running; `npm run mac:check` passes | |
| Live sync | A new file in the study folder shows in Study on the phone within 3 minutes | |
| Offline iPhone | The offline journey in device-checks.md passes in airplane mode | |
| Versions | App and commit, Node, Supabase CLI, iOS and macOS, recorded here | |

## 1 Jan: tag

1. Set `package.json` to 2.0.0, and turn CHANGELOG.md's Unreleased section into
   `## [2.0.0] - 2027-01-01`. The Release workflow refuses a tag that doesn't match.
2. Delete the stale local tags first. This Mac still has `v2.0.0`, `v2.1.0` and `v2.2.0` from the
   September numbering. They were never pushed (origin has only `v1.0.0`), but `git tag v2.0.0`
   fails while the old one exists. Use `git tag -d`.
3. Tag main's head `v2.0.0` and push the tag. The Release workflow publishes the notes.

## Rollback

| Part | How |
| --- | --- |
| Website | Vercel → Deployments → promote the previous production deployment. Instant, with no rebuild |
| Database | Leave 070–073 in place. They only add functions, a generated column and an index, which the 1.x app ignores. There are no down migrations |
| Functions | Revert the `study-search` change in a PR. Its merge's Deploy redeploys the earlier function, and the migrations stay |
| Mac agent | After the revert merges, pull `~/Acadkit` and run `npm run mac:install` |

## Known limits

- Four candidates stay only if their device checks pass: the split view, ⌘K, Studio and the
  connected navigation.
- The phone embeds searches with the edge function's gte-small, while the close-match line (0.847)
  was set on the Mac's copy. "Search on the phone" in device-checks.md confirms they agree.
- Connected navigation needs Safari 18 or later. Older browsers open the page without it.
- CI runs the browser tests in Chromium only. Safari runs are local (`test:iphone`, `test:mac`).
- Functional copy is English only (`src/lib/copy.ts`). A translation would add a second catalog.
