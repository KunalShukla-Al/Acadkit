# How the instant Mac link works

When I delete a file, upload one or share one from the phone, my Mac acts on it within a second
or two instead of at its next 3-minute check. The phone also shows whether the Mac is awake,
syncing or asleep. Both run over one private channel between the Mac and AcadKit.

## The path a request takes

1. **The phone writes the request.** A delete goes into `study_file_deletions`, and an upload or a
   share into `study_uploads`, as they always did.
2. **The database tells the Mac.** A trigger on each of those tables sends one message on my
   private Realtime Broadcast channel, `mac:<pin>`, for each insert (migration 054). Deleting a
   whole folder still sends one message, not one per file.
3. **The Mac hears it.** The folder watcher (`scripts/mac/watch.mjs`) listens on that channel with
   the service key (`scripts/mac/link.mjs`) and starts the sync's tick at once. The tick does what
   the request asks, as before: trashes the file, downloads the upload, files the share.
4. **The phone sees it done.** The change comes back to the app over the app's own live updates.

The message carries only what kind of request it was and how many rows. The request itself stays
in the table, so a lost message loses nothing: the 3-minute check still finds it.

## Sync now

Pulling down at the top of Study asks the Mac to sync at once. The app calls `ask_mac_to_sync`
(migration 070), which checks that the PIN is mine and sends one `sync` request on the same channel.
Nothing is stored for it: the Mac's tick syncs whatever changed, and if the message is lost, the
3-minute check does the same a little later.

The line under the pull follows the Mac's presence: asking, syncing, up to date, or asleep. If the
Mac doesn't start within 20 seconds, the line says it hasn't answered. Once the tick ends, Study
fetches its files again.

## Open on the Mac

A file's long-press menu has Open on your Mac. The app calls `ask_mac_to_open` (migration 071),
which checks the PIN and the path (relative, no `..`, no backslashes) and sends one `open` request
with the path. The Mac opens it as a double-click in the Finder would (`scripts/mac/open.mjs`),
after the same checks a delete gets: inside the study folder, links included. It needs no sync,
and an asleep Mac misses it; the phone says so.

## Awake, syncing, asleep

On the same channel the Mac keeps a presence, "awake", or "syncing" while a tick runs. When the
Mac sleeps its connection drops, and its presence goes with it, so the phone reads that as asleep.
Study shows it beside the time of the last sync.

The app may watch that presence for my own PIN and nothing else on the channel (migration 055).
Only the service key, which lives on the Mac, may read requests there. The app sends none itself:
they go through the database, by the triggers and `ask_mac_to_sync`.

## When it isn't instant

- **The Mac is asleep.** Nothing can reach it; the request waits in its table, and the Mac acts
  at the first tick after waking.
- **The connection dropped.** supabase-js rejoins by itself, and the sync log says
  `link: back on mac:<pin>`. Until then, the 3-minute check carries on.
- **A tick is already running.** The request is taken straight after it.

## Why Broadcast

Live updates used to come from Postgres's change log (WAL), which Supabase polls whether or not
anything changed; that polling was the largest single load on my database. A Broadcast message is
sent only when something happens. [ADR 0004](adr/0004-broadcast-instead-of-wal-realtime.md) has
the reasoning and what it costs.
