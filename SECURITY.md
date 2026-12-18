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
| Signing in | Email and password through Supabase Auth, and optionally two-step sign-in: a six-digit code from an authenticator app after the password (Settings → Account). The database enforces it, so a leaked password alone reads nothing (below). A lost authenticator is removed from the Mac with `npm run mfa:reset -- <email>`, which takes the service key. |
| Every row | Row-level security on every table, `to authenticated`, checking that the account owns the row's PIN (`private.owns_device`, migrations 015 and 049). The 4-digit PIN names the rows; it is not the lock. For an account with an authenticator, owning a PIN also needs a session that gave its code (`private.second_factor_ok`, migration 077), and that one check also covers the realtime topics, the study files and the account's functions. pgTAP tests (`supabase/tests`) check every table's policies, and run in CI. |
| The page | A Content-Security-Policy in `index.html` (`src/lib/csp.ts`): scripts run only from AcadKit's own origin or as the three inline scripts it ships, each pinned by its hash, and the page connects only to itself and Supabase. Every end-to-end test runs under it and fails on anything it blocks; on a device, a blocked request is filed as a crash report, origin only. Headers (`vercel.json`) refuse framing, MIME sniffing, a cross-origin opener and the device features AcadKit never uses, and send no referrer to other sites. |
| Notifications | A tap opens a page of AcadKit, whatever the push says; a link to another site opens the home page instead. |
| Study files | A private bucket (`study-files`), readable only by the PIN's owner; the viewer reads through the client, and a download is a signed link that lasts an hour. |
| The Mac's access | The service-role key, in the repo's `.env.local` on the Mac and in the edge functions' secrets, never in the app. Anything prefixed `VITE_` is bundled into the app, so the service key never gets that prefix. |
| The tracker | Its entries stay in the browser's storage on the device and never reach Supabase. Its week cards read Money's spending from what the device already holds, and ask the server for nothing. The optional lock is a passkey on the device: opening asks for Face ID or Touch ID, and the app checks that the device verified the user. The passkey also gives a secret (WebAuthn's PRF extension) that the entries are sealed with, as AES-GCM under a key derived by HKDF. The key lives in memory only while the section is open, so the browser's storage holds ciphertext. A backup is sealed under a second secret from the same passkey and opens only with it. Where the passkey gives no secret, the lock says so and closes the screen only. |
| Money | Payments are ordinary rows under row-level security. The Mac reads ICICI's texts, emails and the statements saved to Downloads, and uploads only the parsed fields (amount, date, the name ICICI gives, the reference), never a message's text; one it can't read stays on the Mac, and the phone is told only when it arrived. The tracker's lock closes Money too, with the same limits: it keeps the page closed on the phone, and the rows sync like the rest of the account. The pace nudge and the Sunday summary show amounts and a category in the notification itself, lock or no lock. |
| Models | All local ([ADR 0002](docs/adr/0002-ai-stays-local.md)): AcadKit sends no photo, note or recording to a model API, and holds no key to one. An assistant reads it only with the key below. |
| The assistant's key | Off until I make one in Settings → Assistant ([docs/connector.md](docs/connector.md)). 24 random bytes from the database, taken only from a header, limited to 60 requests a minute, and deleted to turn it off. It only reads, and Money only with its own switch on. |
| Deploys | Migrations and functions deploy from CI only after a required reviewer approves the run in the `production` environment. `main` takes changes only through a squashed pull request whose checks pass, and can't be force-pushed or deleted. CodeQL scans every pull request. |

## Where the edges are

- **The edge functions read with the service role**, so for those the function, not row-level
  security, is the boundary.
- **The assistant's key opens marks, attendance and notes without two-step sign-in**, to whoever
  holds it, until I turn it off. What an assistant reads stays with the company behind it.
- **Leaked-password protection** (checking passwords against breach lists) needs a paid
  Supabase plan, so it's off.
- **The Mac holds the keys.** Anyone with my Mac's login has the service key and the study folder.
- **Dependencies** are pinned by `package-lock.json`, and Dependabot proposes updates, each one
  through the full CI before it can merge.
