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

## Results

| Check | Date | Device and iOS | Result |
|---|---|---|---|
| Offline journey | | | not yet run |
| Haptics | | | not yet run |
| Pull to sync | | | not yet run |
| Tab bar at the bottom | | | not yet run |

## Failures

None recorded yet.
