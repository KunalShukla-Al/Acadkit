# Changelog

All notable changes to AcadKit are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/): a major version for changes that break
existing data or installs, a minor version for new features, a patch version for fixes.

## [Unreleased]

### Removed

- The timetable's check that its subjects don't match the portal.
- The heatmap's legend and its "tap a future day" hint; a skip you pencil in still shows its cost.
- The attendance forecast, with its Now / Forecast switch and the "Which classes you miss" card it
  carried. The one thing it was used for, the day a subject gets back over its bar, now sits
  under each subject on Attendance.
- The warning that the last portal sync looks off.
- From each subject's Targets card: the line with its split and what's returned, the attendance
  note, and the box saying what the end-sem needs. The target and the component rows stay.
- The More button in the phone's top bar: holding the corner opens Skips, History and Settings.
  More stays in the Mac's sidebar.
- The portal bookmarklet and the `portal-ingest` function behind it: every attendance update came
  from a pasted page. Pasting stays.
- The SwiftBar menu-bar plugin, which needed an app this Mac doesn't have.
- The weekly forecast log and the grade-odds simulation that only it used. Past entries stay in
  the data export.
- The theme generator on the Design page.
- The iPhone's Shortcuts (alarm, Focus, share sheet), the calendar subscription and the feeds behind
  them; the iPhone card leaves Settings.
- The Apple theme. Brutalist and OLED remain; a stored Apple theme opens as Brutalist.
- Pasting marks or a timetable from the portal, and "Copy every subject's marks". Pasting the
  attendance page stays.
- The expected end-sem score in Settings. A subject's own expected score, set on its Targets card,
  still counts.
- The "Assume present" switch: unmarked past classes are now always counted as attended, with
  Catch up and Undo in Settings as before.
- The animated explainers: tapping a number no longer plays how it was worked out, and the captions,
  the voice and "Make a video" go with it. The numbers themselves are unchanged.
- Autopilot, the class recorder, flashcards, and Siri's questions with the Leave and Screenshot
  Shortcuts. In a month of use they had read one notice, recorded no lecture, reviewed no card and
  marked nothing absent. The share sheet, the alarm and Focus Shortcuts, search and Everything
  connected stay. Their tables stay in the database, empty, until a later migration drops them.

### Added

- An AI assistant such as Muse can read AcadKit: classes, attendance, marks, tests, the study plan,
  the syllabus, past questions, and the notes themselves. Settings → Assistant makes the key, shows
  when it was last used and turns it off. It can't change anything, and Money stays closed to it
  unless I switch that on.
- Money: a small model on the Mac reads an ICICI text or email no template reads, and proposes the
  payment it records. It waits under "To confirm" with Add and Dismiss, and a notification says
  so. The model finds the amount, name, date and reference, each kept only if the message carries
  it; the message's own words decide the account, the direction and whether it's a payment.
- Two-step sign-in: Settings → Account sets up an authenticator app (scan the code, open it in the
  iPhone's Passwords, or type the key), and every new sign-in and password reset then asks for its
  six-digit code. The database refuses the account's data to a session without it.
  `npm run mfa:reset` removes a lost authenticator from the Mac.
- Classroom: an announcement that dates a test ("CT-1 on 25 Jan at 10 AM") becomes a suggested
  exam, and a new material shows on its subject's page in Study as a link into Classroom.
- The tracker's lock encrypts its entries. The Face ID or Touch ID passkey gives a secret that
  seals them on the device, so the browser's storage holds ciphertext, and they're dropped from
  memory each time it locks. Turning the lock off writes them back in the open.
- An encrypted tracker backup. Back up asks for Face ID and saves a file only that passkey opens;
  Restore opens one on an erased tracker or another device that has the passkey.
- Tapering limits in the tracker. Under a limit, Down by lowers it that much each week after this
  one, until it reaches Down to; changing either carries on from where the limit has got to.
- Savings goals in Money. Each sets its monthly amount aside on the 1st like rent, until it reaches
  its target; what's left, "a day" and the pace nudge all count it. A goal opens to change its
  amount, keeping what it saved, or to remove it.
- The portal check: at 13:00 and 18:00 my Mac signs in to the student portal in its own Chrome
  profile (AcadKit Browser) and checks its attendance against my marking. Attendance and a push
  name the subject and the class the portal counts differently, and say when the portal wants a
  sign-in. A teacher's late entry never counts as a difference. Settings turns it off, runs a
  shadow week that only reports, or turns it on, when my own marking sets every number and the
  portal's sits beside it. A Mac asleep at check time checks when it wakes. Migration 075.
- The portal check reads Internal Mark Details once a day. Marks and a push say which marks went
  up on the portal and which differ from what I typed, with the check on adding new ones to my
  marks. A score typed out of the paper's total matches the portal's scaled one, and FP, FML,
  FMT and PBL marks line up with FT and Project ones.
- The portal check reads the FET academic calendar at each check. With the check on, its day
  orders, holidays and last working day set the semester, and a declared holiday it now carries
  is folded in; Calendar and a push say which days ahead change. Migration 076.
- The portal check reads the Exam Time Table once a day. Each end-sem for a subject of mine
  becomes an End Sem deadline with its hall and seat, a moved one follows, and one I typed on
  another day gets a push.
- The portal check reads my results daily in January, June and July. History shows the portal's
  CGPA and credits, a push names each official grade a predicted semester got wrong, and with
  the check on the archive takes the official grades.
- Classroom: the Mac reads Google Classroom's emails from Mail every 2 minutes, before I delete
  them. A new assignment or question with a due date becomes a suggested deadline, and every
  post is kept on the Mac.
- Money, opened from beside Today's greeting next to the tracker: every payment by day, logged
  from ICICI's texts and emails, which the Mac reads every minute. Each day shows what was spent;
  transfers and money in have lines of their own. A tap files a payment under a category, and
  every payment to that merchant moves with it, however ICICI spells the name. Cash takes the
  amount, a category and Add. Any payment keeps a note. The tracker's Face ID lock closes Money
  too, and one unlock opens both. The data export and import carry Money (export version 3).
- Money's month: one budget from the 1st, and what's left of it with a day's share. Rent,
  autopays, standing instructions and EMIs are set aside on the 1st, at the amount ICICI announced
  or else last month's, and a tap marks rent monthly. A spend over ₹15,000 asks once whether it's
  a one-off, which counts in spent but stays outside the budget. Coming up lists each payment set
  aside and what's announced for next month; Subscriptions lists every mandate and monthly payment
  with what it costs a month.
- Money in: a UPI reversal cancels the payment it names, and money back from a name already paid
  is a refund that comes off spending. A credit can pay back one payment instead. A transfer stays
  outside spent until a tap counts it as spending, and the month shows money in and transfers on a
  line of their own. A tap says a name is a person: their payments file under People, and People
  keeps each person's balance, with one tap to merge two of ICICI's spellings.
- Statements: an iMobile statement saved to Downloads on the Mac adds what texts and emails
  missed, from the day Money started reading, and its balances are checked before any of it is
  added. A UPI payment paid by hand waits for ICICI's record, which takes its place and keeps its
  category and note; logging one whose record is already in files that record instead. A push on
  Sunday morning asks for the week's statement.
- Money's pushes: one when today's spend passes what "a day" allowed this morning, once a day,
  and on Sunday at 20:00 the week's spend against the week before, with where most of it went.
- The tracker's week cards show Smokes & drinks spending and all spending from Money, in place of
  the price × count estimate, from what the phone already holds: the tracker still makes no
  request.
- Money's page takes the ledger look: what's left and a day's share on one line, a bar of the
  budget split into spent, set aside and left, and each day as a passbook block where a filled dot
  marks what counts as spending and an empty one what doesn't. One-offs show under the figures as
  outside the budget.
- "Credit card in use", under Budget and off to start: while it's off, the card's own spends count
  nowhere and its bill counts as an EMI, and a card spend sends a push to switch it on. On, the
  card's spends count and its bill is a transfer.
- A tracker, opened from beside Today's greeting, for cutting down habits: one entry a day (Habit,
  urges not acted on, cigarettes, soft drinks, study and walk/exercise minutes, sleep time,
  trigger, note) with +1 / −1 buttons that keep the time of each tap. Weekly totals sit against
  the week before, with optional weekly limits ("Habit: 14 of 20"), money spent at prices I set,
  a weekly weight and a chart of Habit. Patterns shows a grey year heatmap, when in the day the
  taps come, how different kinds of day compare, and the triggers written most; earlier triggers
  come back as one-tap chips. Below the patterns sit every day logged (a tap edits one) and CSV
  export and import. A swipe moves between Today, Week and Patterns. There's a six-week review.
  It stays on the device: no sync, no backup, no reports. Face ID or Touch ID can lock it, and
  asks as soon as the tracker opens.
- Study's Mac line says when the last sync was partial: "Your Mac's last sync was partial · 2 files
  left out". Tapped, it names each file and why: over 50 MB, no room left in storage, unreadable on
  the Mac (with its last version still showing), or an Office file that wouldn't convert for a
  preview. A clean sync still reads "Your Mac is keeping up".
- Password reset. "Forgot your password?" on the sign-in screen emails a link, and the answer reads
  the same whether or not the address has an account. The link opens a page to choose a new password;
  one that has expired, been used or been cut short says so and offers a new one.
- Attendance shares as an image, the way Marks shares the semester: overall, then each subject.
- Each subject under its bar, 75% or 65% on medical leave, says the day it gets back over by
  attending every class, or that it can't this semester. Over its bar, the line goes.
- Run-up tasks can carry what to study them from: videos with their length and channel, and the past
  exam questions to write afterwards, each with its paper, marks, text and a link that opens the
  paper. Each question has its own tick. A task's file can open at a set page.
- A declared holiday can now either shift the day orders forward (as before) or cancel just its own
  day order, leaving the rest of the week on its usual rotation - the college does both, depending on
  the holiday. Calendar offers both when you declare one, and names the day order each choice affects;
  an existing holiday says which kind it is. Holidays declared before this update keep shifting.
- Class Saturdays. A weekend or official holiday that the college runs as a class day can be marked
  on Calendar with the Day Order it follows. Today, attendance, forecasts, reminders and the
  iPhone calendar treat it as a working day, and the weekday rotation stays as it is.

### Changed

- Reminders come before you'd leave for class. Each class's reminder arrives 15–20 min ahead and
  says whether you can skip it and how many that leaves to spare, or why not. The day's plan (its
  day order, what can be skipped and what can't) and any subject under its bar come at 7 AM on
  every class day, before the first class, instead of at 8. The 6 PM nudge says unmarked classes
  count as attended.
- An attendance subject opens on a tap, with no arrow, to its total, attended, absent and remaining
  classes, and grows smoothly instead of jumping. Its skips and its reconciliation with the portal
  leave it: skips are the wallet's, and when the portal last synced is at the top of the page.
- The bunk wallet shows each subject's skips as a number instead of a row of dots.
- A subject's marks card is about a third shorter. The internals total and the on-pace total share
  one line, each mark is a tile with a bar for its share, and the tiles stretch so no row ends short.
  Add marks is a tile too, and it leaves once every internal has its mark or a tile of its own: an
  announced test fills in from its tile, and a marked one still opens to edit. With no plan for a
  subject, that means once the marks' maximums fill its internal weight; marks that overshoot it
  are taken as raw scores, and Add marks stays.
- The corner is a lime squircle floating clear of the screen's edges instead of a quarter-disc cut
  by them, with its tightest corner toward the screen's own. Its menu is one card of three rows,
  Skips, History and Settings, in the same shape, that grows out of it in place of the tilted
  stickers.
- The corner opens the calendar in one tap. Held, or from the new More button in the top bar and the
  sidebar, it opens Skips, History and Settings, and its stickers now arrive in about a third of
  the time. The calendar button leaves the phone's top bar.
- Today leads with the next deadline that carries marks: a test, an assignment or a lab, with its
  countdown and the score it needs.
- In the calendar, "Declare a holiday" folds away until opened, and Settings folds the semester's
  dates under one row.
- A PDF now opens onto paper-shaped pages with a soft sweep where each one is still drawing, instead
  of blank white boxes, and a page fades in the moment it's ready. The pages below the fold read as
  pages on the way rather than gaps, and only the ones actually drawing animate, so a long file stays
  smooth to scroll. Zooming still swaps each page in place, and Reduce Motion turns the sweep and fade
  off.
- On a Retina screen a PDF page now appears in two passes: a quick one at a quarter of the pixels,
  then the sharp one drawn into the same canvas. Fast scrolling meets drawn pages instead of
  shimmering ones, and the sharp text follows a moment later. Screens at 1× and zoom re-draws still
  draw once.
- Word files, spreadsheets and code files now open onto lines of placeholder text with the same soft
  sweep, instead of a bare "Opening…", and a PDF still downloading shows its paper-shaped pages
  already, at the width it will open at.
- The file viewer and a lecture transcript now rise into place over the page they open from, in about
  a quarter of a second, instead of appearing in one frame. Reduce Motion opens them at once.
- The study-folder sync now sends a correct content type for more of what the folder holds: iPhone
  photos (HEIC/HEIF), voice notes (M4A, MP3 and other audio), short clips (MP4/MOV), SVGs, the older
  Office formats (DOC/PPT/XLS), RTF and JSON. These used to upload as `application/octet-stream`, so
  the phone offered a download instead of showing them; now they preview in place. Unknown types
  still fall back to `application/octet-stream`.
- TanStack Query 5.104.5 (was 5.104.0), all three packages. Among the fixes, queued writes now
  start while the window is out of focus; AcadKit runs every write in one such queue.
- supabase-js 2.118.0 (was 2.117.2), with tighter types for generated database types and
  compressed uploads to storage. Nothing AcadKit calls behaves differently.
- read-excel-file 9.3.12 (was 9.3.10). The file viewer no longer fails on a spreadsheet with a lot
  of sheet settings before its first row.
- Reminders can go through [jobq](https://github.com/KunalShukla-Al/jobq) again, my Go job queue,
  behind the `REMINDERS_VIA_JOBQ` secret (off by default, then shadow, then on). Migration 063 brings
  back the two database functions it uses.
- The ball is now the corner: a lime quarter-disc fixed in the bottom-right corner, on top of the
  tab bar, showing today's Day Order. Tapped, the same stickers burst out of it, and it turns into
  their close button.
- With an expected end-sem set, a subject's card on Marks says what's left for the tests ("With
  31 expected in the end-sem, that's 15.5 of the 25 in the tests - 62% of them"), and its
  explainer shows the step.
- Timetable's Add class sits beside the heading.
- Today opens with a greeting by the hour, "you're awake" to "still up?", under a struck-out
  "welcome back, scholar".
- Study shows Projects and This week, with its new files, above the folders again, as before 1.0.0.
- React and React DOM 19.3.1 (were 19.3.0). The patch changes only the Server Components
  transport, which AcadKit doesn't use.
- zustand 5.0.16 (was 5.0.15), with fixes to middleware AcadKit doesn't use, and postcss 8.5.31
  (was 8.5.30), with better source maps for styles that contain `</style>`.
- motion 14.10.1 (was 12.43.0), the animation library, across two majors. Nothing AcadKit uses
  changed shape: every call goes through `motion/react`, and the automatic `@emotion/is-prop-valid`
  prop filter dropped in 13.0.0 was never installed here. Its core is about 6.7 KB heavier, carrying
  hardware-accelerated transforms and the press/tap/drag JS gesture API - the groundwork for this
  month's animation work - so the signed-in-start and all-JavaScript budgets went up to match.
- Vite 8.3.5 (was 8.3.4), with fixes to chunk import maps and the bundled dev server. Build tooling
  only.
- pdf.js 6.4.299 (was 6.3.289), with fixes to fonts, patterns and form fields, and a guard against
  a PDF that hangs the viewer while sizing a text field. Scanned past papers render exactly as before.
- lucide-react 1.61.0 (was 1.59.0), which adds icons; of the ones AcadKit uses, only the brain on
  the habits card changes, by a fraction of a pixel.
- ESLint 10.13.0 (was 10.12.0). Two of the recommended rules AcadKit runs now look further:
  `no-obj-calls` covers `globalThis`, and `no-unsafe-optional-chaining` checks `yield*`. Neither
  finds anything. Lint only.
- typescript-eslint 8.72.1 (was 8.71.0). Most fixes are to rules that need type information, which
  AcadKit's lint doesn't turn on; the parser now also rejects `abstract` before `export`. Lint only.
- globals 17.13.0 (was 17.12.0), whose browser list adds three Web Speech names
  (`SpeechRecognitionResult` and two others). AcadKit uses none of them. Lint only.
- @types/node 26.6.5 (was 26.6.4): `util.styleText` now accepts hex colors mixed into an array of
  formats. AcadKit's scripts don't call it. Types only.
- Babel 8.0.9 (was 8.0.6), which runs the React Compiler over AcadKit's components during the
  build: parser and helper fixes. The built app is byte-for-byte the same. Build tooling only.
- @playwright/test 1.64.1 (was 1.63.0), the end-to-end test runner, with refreshed browser builds
  and runner fixes. The suite passes unchanged. Test tooling only; the app ships none of it.

### Fixed

- Restoring a backup (Settings → Data → Import) brings back what it used to leave out. A new
  "Study progress" option restores the day-plan, Desk and syllabus progress. Each mark keeps the
  date it came in, and each deadline keeps the file it was read from. A subject you already have
  takes the backup's marks plan, target grade, medical leave, short name and faculty wherever yours
  has none, so an account set up from the portal doesn't lose them. A rehearsal restores one
  account's backup on a second account and compares the two (`npm run db:rehearse`).
- Reset this account (Settings → Data) deletes everything the account keeps, in one step: the
  portal and forecast histories the app couldn't delete before, and the day-plan, Desk and syllabus
  progress it left behind. A copy of your data downloads first, and this device's offline
  downloads and opened files go too. The sign-in, this phone's notifications and the study files
  from the Mac stay, and the dialog says so. It was "Delete everything?" and "Everything wiped".
- Export my data now includes the day-plan, Desk and syllabus progress (export version 2), and the
  line under it says the study files aren't in it.
- Importing a backup is all or nothing. A file with a row the database would reject (a mark typed
  "Quiz", say) is refused before anything is written, and if a write still fails partway, the ones
  already made are taken back, so the account is left as it was. Before, a failed import could
  leave new subjects, a replaced timetable and added attendance behind.
- Class reminders now count the classes marked after a portal sync made earlier the same day, as
  Attendance does. A sync dates itself the day it runs, so one made before that day's classes made
  the reminders skip the whole day: on 12 Nov they read OS as 42 of 60 while the app showed 43 of 62.
- The installed iPhone app no longer opens with the tab bar floating above the bottom edge over a
  dark strip. iOS measures the screen short in home-screen mode until the page first scrolls, so
  on a page too short to scroll, such as a four-class Timetable day, the gap stayed. The app now
  scrolls one pixel and back when it opens and whenever it comes back to the front.
- The installed app no longer crashes after an update that changes the file viewer. The precache
  left out a small file that Today and the Run-up chip import, so the old version fetched it from
  the server, where the update had replaced it. On 25 Nov the iPhone showed the crash screen until
  the app was closed. The file is precached now, and `npm run precache` fails a build whose
  precache misses anything a precached file imports.
- Reload app on the crash screen, and the automatic reload after a missing file, now open the
  waiting update. A plain reload kept the old version, which failed the same way again.

- Class reminders used the day before's day order after a holiday that cancels in place: from
  10 Nov they followed 9 Nov's cancelled Day Order 3 onward, a day behind. The reminders now read
  the calendar exactly as the app does, and a test keeps the two in step. The same lag made the
  6 PM nudge check the wrong day's classes and say marked days were unmarked.
- The Mac's sync no longer hangs when the network drops mid-request: every request now has a time
  limit, and the sync log shows each step as it runs.
- The semester switch finds the next semester's folder beside the current one, wherever that is,
  and may move an old folder in Downloads to the Trash as it does one in Documents.
- A link in Run-up, Exam prep or This week now follows a file that was moved or renamed in the
  study folder instead of dropping. Each file is stored by its contents, so the sync matches the
  moved file to its old path by content and re-points the link; renaming a subject folder no
  longer breaks every link into it. It reports what it followed, and a link whose file is truly
  gone still falls away with the same warning as before.
- Classes marked on the day of a portal sync now count. A sync dates itself the day it runs, so
  one made after midnight hid every class marked later that day; now only classes that started
  before the sync are left to the portal.
- The AcadKit Focus and AcadKit Shortcuts stopped with "an action could not be found": two of
  their actions were missing their full name. The Mac now rebuilds a Shortcut whenever the code
  that builds it changes.
- A subject's skips were never capped at the classes left ("skip 13 more of the remaining 5"),
  which also hid the date it was safe to skip everything up to.
- Skips asked for one class too many on medical leave: 0.65 × 100 came out a hair above 65.
- Add to Home Screen on iOS 26 still drew a letter instead of the icon. The touch icon now sits in
  the page as a data URI, so the sheet needs no fetch; each manifest icon has one purpose, since
  iOS passes over "any maskable"; and the `-180x180` names iOS also asks the site for are real
  PNGs.

### Security

- A Content-Security-Policy: scripts only from AcadKit itself or its three inline scripts by hash,
  connections only to itself and Supabase. The end-to-end tests run under it, and a device files
  anything it blocks as a crash report.
- Headers that refuse framing and MIME sniffing, isolate the window from other sites' openers,
  send no referrer to other sites, and turn off camera, microphone, location and payment.
- A notification's tap opens only AcadKit's own pages.
- The reminder function checks its cron secret in constant time.
- `sent_notifications` is closed to the app outright, and the desk's trigger function can't be
  called by name.
- The `feeds` function, unused since the iPhone feeds were removed, is gone from Supabase along
  with its token.
- react-router 7.18.7 (was 7.18.4): fixes a high advisory on route matching that could hang the
  page, and one on prototype pollution through turbo-stream, which AcadKit's client-only router
  never decodes. cross-spawn 7.1.2 and terser 5.51.4 fix build-tool advisories.
- fast-uri 3.1.9 (was 3.1.2), which the service-worker build pulls in through ajv: fixes seven
  advisories about host confusion, request forgery and port injection. Build tooling only; nothing
  in the app people load used it.
- brace-expansion 2.1.7 (was 2.1.0), under the same build's file matching: fixes two advisories
  where a crafted pattern takes quadratic or exponential time.
- zod 4.6.7 (was 4.6.5), which the React hooks lint rules use to check their options: fixes an
  advisory where validating an oversized collection exhausts memory. Lint only.
- serialize-javascript 7.1.4 (was 7.0.5), which the service-worker build uses to minify: fixes a
  low advisory where a function ending in `</script` was left unescaped. Build tooling only.
- happy-dom 21.0.4 (was 20.14.5), the DOM the unit tests run against: fixes a high advisory where
  an unsanitized import alias in parsed markup could run code on the host. Test tooling only; the
  app people load never parses untrusted HTML through it.

## [1.0.0] - 2026-10-21

The first release: attendance, marks, the Day Order timetable and my study files, on the phone
and the Mac, with the Mac doing the heavy work on models that run on it.

### Added

#### The app

- Five tabs. Today has the day's classes, then what's due, and above them only what needs me.
  Timetable has each Day Order's classes. Attendance and Marks each have their number and their
  subjects. Study has my notes folder, search and the viewer. A phone switches tabs from a bar I
  can swipe, a Mac from a sidebar.
- The Run-up sits in the top bar as a chip that counts the day's targets. A lime ball on the
  screen's edge shows today's Day Order; tapped, the calendar, the days I can skip, flashcards,
  past semesters and settings burst out of it as stickers. It drags to either edge.
- Attendance: how many classes each subject can spare, what it takes to get back above the bar
  (75%, or 65% with medical leave), a forecast, and a heatmap of the semester.
- Marks: what each remaining test has to return for the grade I want, with expected marks, the
  predicted SGPA and the odds of each grade.
- The timetable and calendar follow SRM's 5-day rotating Day Order, with holidays I declare.
- The Run-up: a day-by-day plan to the last end-sem, with each day's targets to tick, and a page
  for every test: the target, how it's marked, past-paper questions by unit, and what to read.
- Show your work: tap a number (classes to spare, marks needed, the predicted SGPA) and a short
  animation plays how it was worked out, with captions and an optional voice spoken on the
  device. It saves as a video, and reduced motion gets stills.
- Study: my notes folder from the Mac, search inside files and lectures, and a viewer for PDF,
  Word, PowerPoint, spreadsheets and code. Under each page, one line says where else the same
  idea turns up: a slide, a past-paper question, a moment in a lecture, a board photo.
- Flashcards from past papers, on a Leitner schedule, opened from the ball, which counts the
  cards waiting.
- Portal data in one paste: attendance, marks and the timetable from the SRM portal, and a
  bookmarklet that copies every subject's marks at once. No password is kept.
- Continue on the other device: the page I was reading on the phone opens at that page on the
  Mac, and the other way round.
- Tomorrow offline: in the evening, tomorrow's class and test files download, and Settings says
  when they're ready.
- Reminders before classes and deadlines, and a low-attendance alert.
- Works offline as an installable app, and syncs across devices when signed in.
- A loud look: lime on near-black or near-white, oversized lowercase titles in Chakra Petch, and
  copy that talks back ("currently trapped", "30 min of your life left"). Light and dark, with
  OLED black as the quiet choice.

#### On the Mac

- The sync mirrors my study folder to the app within about 15 seconds of a change, shrinks big
  scans for upload, and keeps the bucket under its 1 GB.
- Autopilot reads what I share or download with a vision model on the Mac (Qwen3-VL in Ollama):
  a notice becomes tests and deadlines I can undo, notes and board photos are filed by course
  and the class they were taken in, and past papers are read question by question.
- The class recorder transcribes lectures recorded in Voice Memos with whisper.cpp, lines them
  up with the day's slides, and makes what was said searchable. The audio stays on the Mac.
- The night shift does the long jobs at 02:00 on the charger, and a morning notification says
  what it did.
- The instant link: a delete, upload or share on the phone reaches the Mac in about a second,
  and the phone shows whether the Mac is awake, syncing or asleep.
- The menu bar shows the day, the next class and how each job went, with Sync now, Open Today
  and Pause Autopilot.
- Finder → Quick Actions → Send to AcadKit phone.

#### On the iPhone

- Shortcuts my Mac builds for my account: an alarm before the first class, Do Not Disturb
  through class hours, a question before marking the rest of the day absent when I leave
  campus, and sending files and screenshots to the study folder.
- Hey Siri, AcadKit: "can I skip OS", "what do I need in DSA", "when is my next test", "I'm
  absent in OS".
- Back Tap: a screenshot of the portal's attendance or marks page updates the app.
- Every class, test and deadline in the iPhone's Calendar, as a subscription.
- All of it through one private link I can revoke.

#### Underneath

- `packages/core` holds the rules (dates, the Day Order calendar, attendance, grades, the marks
  plan, Siri's grammar), and the app, the feeds function and the Mac all use it.
- Row-level security on every table, checked by pgTAP tests.
- The parts that run a model are measured against answers I know, in `EVAL.md`.
- Unit, browser, accessibility, screenshot and Lighthouse checks; the browser tests also run as
  an iPhone and as a Mac in Safari's engine.
- Migrations and functions deploy from CI after a merge, once approved.
- Decision records in `docs/adr`, a security policy, and a pre-commit hook.
