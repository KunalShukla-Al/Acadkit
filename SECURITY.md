# Security

AcadKit holds one student's attendance, marks, timetable and study files: mine. This page says
what protects them, where the edges are, and how to tell me about a problem.

## Reporting a problem

Please don't open an issue for it. Use **Security → Report a vulnerability** on the repository,
which opens a private advisory only I can see (private vulnerability reporting has to be switched
on in the repository's settings for that button to show). Say what you found, how to reproduce
it, and what it lets someone do. I'll reply within a week, fix what's real on `main`, and say in
the advisory when it's fixed.

Only the latest release on `main` gets fixes.

## What protects what

| What | How |
| --- | --- |
| Signing in | Email and password through Supabase Auth. |
| Every row | Row-level security on every table, `to authenticated`, checking that the account owns the row's PIN (`private.owns_device`, migrations 015 and 049). The 4-digit PIN names the rows; it is not the lock. pgTAP tests (`supabase/tests`) check every table's policies, and run in CI. |
| Study files | A private bucket (`study-files`), readable only by the PIN's owner; the viewer reads through the client, and a download is a signed link that lasts an hour. |
| The Mac's access | The service-role key, in the repo's `.env.local` on the Mac and in the edge functions' secrets, never in the app. Anything prefixed `VITE_` is bundled into the app, so the service key never gets that prefix. |
| The tracker | Its entries stay in the browser's storage on the device and never reach Supabase. Its week cards read Money's spending from what the device already holds, and ask the server for nothing. The optional lock is a passkey on the device: opening asks for Face ID or Touch ID, and the app checks that the device verified the user. Nothing is checked on a server, so the lock keeps the section closed to someone holding the unlocked phone, but it doesn't encrypt the entries, and anyone with the device's browser storage can read them. |
| Money | Payments are ordinary rows under row-level security. The Mac reads ICICI's texts, emails and the statements saved to Downloads, and uploads only the parsed fields (amount, date, the name ICICI gives, the reference), never a message's text; one it can't read stays on the Mac, and the phone is told only when it arrived. The tracker's lock closes Money too, with the same limits: it keeps the page closed on the phone, and the rows sync like the rest of the account. The pace nudge and the Sunday summary show amounts and a category in the notification itself, lock or no lock. |
| Models | All local ([ADR 0002](docs/adr/0002-ai-stays-local.md)): no photo, note or recording goes to a model API, and nothing holds a key to one. |
| Deploys | Migrations and functions deploy from CI only after a required reviewer approves the run in the `production` environment. |

## Where the edges are

- **The edge functions read with the service role**, so for those the function, not row-level
  security, is the boundary.
- **Leaked-password protection** (checking passwords against breach lists) needs a paid
  Supabase plan, so it's off.
- **The Mac holds the keys.** Anyone with my Mac's login has the service key and the study folder.
- **Dependencies** are pinned by `package-lock.json`, and Dependabot proposes updates, each one
  through the full CI before it can merge.
