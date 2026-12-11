# Checks on my iPhone and Mac

What the browser tests can't prove, run by hand on the real devices before v2.0. Each check has
its steps, what passing looks like, and a row in the results table. A failure gets a line under
Failures and an issue, and blocks the release until it's fixed or accepted.

## Offline journey (15 Dec)

The automated half is `e2e/offline-journey.spec.ts`: Chromium, with every request to the backend
failing after a reload. This is the half only the phone can do.

1. Open AcadKit from the Home Screen, signed in, on Wi-Fi.
2. On Today, tap a class's subject name. The subject page opens.
3. Open a PDF with several pages from its files, and tap the pin beside Find. Wait for the green
   check ("Kept offline").
4. Close AcadKit fully (swipe it away), then turn on Airplane Mode with Wi-Fi off.
5. Open AcadKit again. Go to Today → the same subject → the same file.
6. Tap the page count, go to page 4.

Passing: the file opens with no signal, it's the same file (name, page count), and page 4 is
page 4's content. Study's offline meter still lists it.

## Haptics (#115)

1. Settings → Phone and Mac: Haptics is on.
2. Mark a class present, tick a Desk task, grade a Practice question.

Passing: one light tap on each. With Haptics off, none.

## Pull to sync (#117)

1. With the Mac awake, pull down at the top of Study until it says "Let go to sync your Mac",
   and let go.
2. Put the Mac to sleep and pull again.

Passing: the line goes "Asking your Mac to sync…" → "Your Mac is syncing…" → "Your Mac is up to
date" within a few seconds; with the Mac asleep it says so at once. Safari's own rubber-band
bounce doesn't fight the pull.

## Tab bar at the bottom (#75)

Passing: on the iPhone, the tab bar sits on the bottom edge with no gap under it, on every tab.

## Search on the phone (22 Dec)

The phone embeds queries with the edge function's gte-small; the eval used the Mac's copy. This
checks that the close-match line (0.847) and the scope behave the same once Deploy has applied 072
and 073 and redeployed `study-search`.

1. Study → search "when is the A* heuristic admissible", press Enter.
2. Search "light reactions of photosynthesis", press Enter.
3. Open Computer Organization's subject page, search "Booth multiplication" there.
4. In Study's search, tap a course chip, then Unit 2.

Passing: (1) puts an AI Unit 2 file first, with no "Nothing here matches closely" line; (2) shows
that line above its results; (3) puts a COA file first; (4) narrows the results, and each says its
unit.

## Results

| Check | Date | Device and iOS | Result |
|---|---|---|---|
| Offline journey | | | not yet run |
| Haptics | | | not yet run |
| Pull to sync | | | not yet run |
| Tab bar at the bottom | | | not yet run |
| Search on the phone | | | not yet run |

## Failures

None recorded yet.
