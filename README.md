# AcadKit

[![CI](https://github.com/KunalShukla-Al/Acadkit/actions/workflows/ci.yml/badge.svg)](https://github.com/KunalShukla-Al/Acadkit/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

My academic app for SRM KTR: attendance, marks and SGPA, the Day Order timetable, deadlines and my
study files, on my phone and my Mac. It's a PWA that syncs across devices, and my Mac does the
heavy work: it mirrors my study folder, indexes it for search, and links notes, slides and past
papers that are about the same thing.

<p align="center"><img src="public/demo.webp" width="300" alt="AcadKit on a phone: Today's classes and deadlines, Attendance, Marks, the corner opening onto the calendar and marking a class, the days you can skip, and Study" /></p>

## Five tabs

<p align="center">
  <img src="docs/screens/today.webp" width="150" alt="Today: the class on now, the day's classes and what's due" />
  <img src="docs/screens/timetable.webp" width="150" alt="Timetable: a Day Order's classes" />
  <img src="docs/screens/attendance.webp" width="150" alt="Attendance: the overall gauge and each subject" />
  <img src="docs/screens/marks.webp" width="150" alt="Marks: the predicted SGPA and each subject's internals" />
  <img src="docs/screens/study.webp" width="150" alt="Study: the study folder and search" />
</p>

- **Today**: a greeting by the hour, the day's classes, the one on now and the one next, then
  what's due. Above them only what needs me: a suggestion, a page to continue, an undo.
- **Timetable**: the classes of each Day Order, on SRM's 5-day rotation.
- **Attendance**: how many classes each subject can spare, what it takes to get back above the
  bar, a forecast, and a heatmap of the semester.
- **Marks**: the predicted SGPA, each subject's internals, and what each remaining test needs for
  the grade I want.
- **Study**: my notes folder from the Mac, with search inside files, a viewer for
  PDF, Word, PowerPoint, spreadsheets and code, and on each page what links to it: a moment in
  class, a past paper's question, another set of notes ([how a link is chosen](docs/connected.md)).

The **Desk** is a chip in the top bar that counts the day's targets. It opens the day-by-day plan
to the exams, the topics each test is likely to ask, and practice from every past paper, with
Claude on the Mac a tap away ([docs/desk.md](docs/desk.md)). Its Code screen runs C, SQL, Python and
machine programs in the browser, checks them, steps through them line by line, and marks methods worked by hand ([docs/gym.md](docs/gym.md)). The **corner**, a lime quarter-disc above the tab bar showing today's Day Order, opens the
calendar in one tap; held, or from More in the top bar, it opens past semesters and settings. Today leads with the next thing that carries marks.

## On the Mac

- **The sync** mirrors my study folder within seconds of a change, and Study says how each Mac
  job went. A delete or share on the phone reaches the Mac in a second
  ([the instant link](docs/instant-link.md)). Setup: `npm run mac:install`.
- **The night shift** shrinks big PDFs and re-indexes at 02:00 on the charger, and the morning
  notification says what it did. Setup: [docs/night-shift.md](docs/night-shift.md).
- **The portal check** reads the student portal's attendance and calendar at 13:00 and 18:00,
  its marks and exam timetable once a day, and my results in January, June and July. It says
  which class a teacher marked differently from me, follows the college's day orders, and turns
  each end-sem into a deadline ([docs/portal-check.md](docs/portal-check.md)).
- **Classroom** reads Google Classroom's emails within 2 minutes, before I delete them, and
  suggests each assignment's deadline ([docs/classroom.md](docs/classroom.md)).
- **Continue**: the page I was reading on the phone is offered on the Mac, at that page; the
  other way, Finder → Quick Actions → Send to AcadKit phone.

## Themes

Settings carries three looks, synced with the account:

- **Brutalist** (the default) — lime on near-black or near-white, oversized lowercase titles in
  Chakra Petch, bordered squircle cards.
- **OLED** — true black with no colour, for an always-on screen.
- **Studio** — warm paper by day, soft charcoal by night, one teal accent and gentle shadows.

Each is a set of light-and-dark design tokens, and a unit test holds every theme to WCAG AA
contrast.

All three share one hierarchy, shown in the Type section of `/design`:

| Tier | Size · weight |
| --- | --- |
| Card title | 18 · 800 |
| Card header | 14 · 700 |
| Body | 14 · 500 |
| Detail | 12 · 500 |
| Eyebrow (`eyebrow` utility) | 11 · 700, uppercase |

- Nothing readable goes below 11px, Apple's floor. `e2e/type.spec.ts` checks it on every screen
  in every theme, with one eyebrow size and one page-title size.
- Card padding follows the card's role: stat tiles `p-3`, list items `p-4` or `px-4 py-3`,
  content `p-5`, hero dials `p-6`, row lists `p-0`.

Motion is brief, and only connects one place to the next (`src/lib/morph.ts`, the browser's view
transitions):

- A subject's name on Today or the Timetable travels into the subject page's title.
- A file's name, in Study or in search results, travels into the viewer's title.
- Each takes about 220ms, and the rest of the page crossfades in 160ms.
- Nothing plays under reduced motion or where the browser lacks view transitions, and cards never
  animate in.

Copy comes in two kinds:

| Kind | Where | Varies by theme |
| --- | --- | --- |
| Functional: states, instructions, confirmations, titles | `src/lib/copy.ts` | No. One precise English line, the catalog a translation would copy |
| Personality: greetings, headings, Wrapped, trends | `src/lib/voice.ts` | Yes. Brutalist talks back, OLED and Studio keep quiet (`useTone`) |

## What stays private

The one model, gte-small for search and links, runs on my Mac, and nothing in AcadKit holds a key
to a model API. The reasons are
in [docs/adr](docs/adr/README.md), and what protects what is in [SECURITY.md](SECURITY.md).

## How well it works

The part that runs a model is measured against answers I know. [EVAL.md](EVAL.md) has the
details, how each was run, and the command to run it again.

| Part | Measured on | Result |
| --- | --- | --- |
| Links by meaning (Everything connected) | 100 links the app shows, a fresh sample, judged by Claude reading both items; my own check is still to do | 73 of the 100 right (64% to 81% at 95% confidence): 80% from a question to notes, 73% from notes to a slide, 68% from a question to a slide. |

On the five tabs, Lighthouse scores 100 for performance and accessibility, signed in
(`npm run perf:screens`).

## Quick start

```bash
npm install
npm run dev:mock    # runs with fake data, no setup needed
```

To use your own data, create a [Supabase](https://supabase.com) project, run the files in
`supabase/migrations/` in order, then add `.env.local`:

```bash
VITE_SUPABASE_URL=https://<project>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon key>
```

and start the app with `npm run dev`. The Mac's side needs `SUPABASE_SERVICE_ROLE_KEY` and
`STUDY_PIN` there too. Never give the service key a `VITE_` prefix: anything prefixed `VITE_` is
bundled into the app, where anyone can read it.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server at http://localhost:5173 |
| `npm run dev:mock` | Dev server on a local mock backend |
| `npm run build` | Typecheck and production build |
| `npm run test` | Unit tests |
| `npm run test:e2e` | Browser tests on the mock (Playwright); `test:visual` for the screen pictures |
| `npm run size` | The built bundle against its budget |
| `npm run perf:screens` | Lighthouse on the five tabs, signed in to the mock |
| `npm run mac:install` | The Mac's launch agents and Quick Action |
| `npm run sync:files` | Mirror the Mac's study folder to the app |
| `npm run send:phone -- <files>` | What the Finder's Send to AcadKit phone runs |
| `npm run demo:record` | Re-record `public/demo.webp` from the mock |
| `npm run errors` | Crash reports from the app, grouped |

## Docs

- [ARCHITECTURE.md](ARCHITECTURE.md): how it's put together and the rules that keep it correct.
- [docs/adr](docs/adr/README.md): the decisions that shape it, and what each costs.
- [EVAL.md](EVAL.md): the measurements above, in full.
- [docs/release.md](docs/release.md): releasing 2.0, the rehearsals, the evidence and the rollback.
- [SECURITY.md](SECURITY.md): what protects what, and how to report a problem.

## Stack

React · TypeScript · Vite · Tailwind · TanStack Query · Motion · Supabase

## License

[MIT](LICENSE)
