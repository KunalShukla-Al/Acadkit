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

## Study Desk gate (22 Dec)

The automated half is `e2e/desk-journey.spec.ts`: one account in a phone and a Mac-sized window at
once, where a tick, an MCQ pick, a revision flag and an attempted mark made on one show on the
other. This half needs the real devices, Sem 4's data and the Mac's Study Desk app.

On the iPhone, from the Home Screen:

1. Open the Desk. Today shows today's Sem 4 plan with its classes; yesterday's unfinished work is
   carried.
2. Open the Calendar: plan days and FT-I's window (25 Jan) are marked. Deadlines lists FT-I for
   each Sem 4 course.
3. Priorities: pick a course and FT-I, then By unit. Topics are ranked with readiness and stars.
4. Practice: answer one Part A MCQ wrong (it grades, and flags To revise). Open a written question,
   tap Show answer, then tap a drawn page: the viewer opens on that page.
5. Ask Claude on that question with the Mac awake: an answer arrives within a minute.
6. Tick one Today task.
7. Open an old `/runup` link (from a notification or Safari history): it lands on the same day.

On the Mac:

8. In AcadKit in the browser, the Desk shows the tick from 6, the MCQ pick and its flag from 4.
9. Quit Study Desk.app, wait for a sync (or pull to sync on the phone), and open it: the same
   tick and MCQ pick are there.
10. In Study Desk.app, mark another question attempted. Quit it, then pull down on Study on the
   iPhone to sync the Mac. Open that question on the Desk: it shows Attempted.

Passing: every step as written, with Sem 4's courses (not Sem 3's) throughout. A step that needs
the Mac awake is retried once after waking it.

## Study beside the preview, on the Mac (23 Dec)

This decides whether the split view stays (docs/mac.md). Find each of these three in Study by
browsing folders, not by search, and note the time for each:

1. Banker's algorithm worked through with numbers, in OS.
2. A Booth multiplication example, in COA.
3. The third normal form defined, in DBMS.

Do the three once in a window narrower than 1,024 px, where files open full screen, and once in a
full-width window with the split. With a PDF open, drag the divider both ways.

Passing: the split is faster on at least two of the three, nothing about it gets in the way, and
the page grows and shrinks with the pane as the divider moves. If not, the split is removed before
the 28 Dec freeze.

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

## ⌘K on the Mac (24 Dec)

This decides whether ⌘K stays (docs/mac.md). Use Safari's installed app, then repeat 1–3 with
VoiceOver on (⌘F5).

1. On Today, press ⌘K and type "os", then Enter.
2. Press ⌘K, type "deadlo", then Enter.
3. Press ⌘K, type "banker", choose Search inside files, then press Enter.
4. Press ⌘K, then Esc.

Passing: (1) opens Operating Systems' subject page; (2) opens the deadlocks file beside Study's
list; (3) lands on Study's results for "banker"; (4) puts focus back where it was. VoiceOver reads
each option's name and its course as the arrows move. If ⌘K is slower than the sidebar for
(1) and (2), it is removed before the 28 Dec freeze.

## Studio on the iPhone (25 Dec)

This decides whether Studio stays. In Settings → Theme, choose Studio.

1. Outdoors in daylight at half brightness, read Today's next class, Attendance's overall figure
   and a subject's marks.
2. Indoors at night with the system in dark mode, read the same three.
3. Switch back to Brutalist, then to Studio again, and close and reopen the app.

Passing: every line reads without squinting in (1) and (2), the tab bar's lit tab is clear in
both, and (3) reopens in Studio. If any fails, Studio is removed before the 28 Dec freeze and the
two existing themes stay.

## Connected navigation on the iPhone (27 Dec)

View transitions need Safari 18 or later. With Reduce Motion off:

1. On Today, tap a class's subject name.
2. In Study, search "deadlocks" and tap the first result.
3. Turn on Settings → Accessibility → Motion → Reduce Motion, and repeat (1).

Passing: in (1) and (2) the name moves into the next page's title in a blink, with no flash of
the old page and no stutter; (3) just opens the page. If (1) or (2) stutters, the morph is
removed before the 28 Dec freeze.

## Pressing a class on the iPhone (11 Dec)

Browser emulation can't show this; Chrome's touch emulation delays every press, the buttons'
included. On a class day:

1. On Today, press and hold a class. Let go, then tap it.
2. On Timetable, press and hold a class's name, then the rest of its row.
3. Start a scroll with your finger on a class.

Passing: (1) and (2) give under the finger at once and spring back on release, with no underline;
the tap opens the subject. (3) scrolls without pressing or opening anything.

## Marks number pad

1. Marks → a subject's Add marks.
2. Type 12.5 on the sheet's pad, tap Out of, type 15, and save.
3. Open it again and tap the Label field.

Passing: no keyboard and no keyboard toolbar while typing the numbers, the sheet doesn't jump as it
opens, and each key taps lightly. The label brings up the keyboard, and the pad steps aside.

## Offline files stay kept

1. Keep a course offline from its page.
2. A week later, after the phone has run short of space at some point, open a kept file in
   Airplane Mode.

Passing: Study's offline line reads "… of" the uploaded folder, with no 500 MB, and the kept file
still opens.

## Results

| Check | Date | Device and iOS | Result |
|---|---|---|---|
| Offline journey | | | not yet run |
| Haptics | | | not yet run |
| Pull to sync | | | not yet run |
| Tab bar at the bottom | | | not yet run |
| Study Desk gate | | | not yet run |
| Search on the phone | | | not yet run |
| Study beside the preview | | | not yet run |
| ⌘K on the Mac | | | not yet run |
| Studio on the iPhone | | | not yet run |
| Connected navigation | | | not yet run |
| Pressing a class | | | not yet run |
| Marks number pad | | | not yet run |
| Offline files stay kept | | | not yet run |

## Failures

None recorded yet.
