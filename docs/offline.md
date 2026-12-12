# Files on this device

Study files open with no signal when a copy is on the phone. Copies get there three ways, and all
three use one store, the file cache (`src/lib/fileCache.ts`, Cache Storage).

| How | What decides | Can be evicted |
|---|---|---|
| Opened | I opened the file before | Yes, least recently opened first |
| Tomorrow offline | The evening run picks the next class day's files (`src/lib/tomorrowOffline.ts`) | Yes, like an opened file |
| Pinned | I pinned the file or its course (`src/lib/offlinePins.ts`) | No, until I unpin it |

## Budgets

| Store | Limit | When it's full |
|---|---|---|
| Unpinned copies | 400 MB (`CAP_BYTES`), one file at most 100 MB | The least recently opened go |
| Pins | No cap of their own: the room the browser says the device has left (`navigator.storage.estimate()`) | A new pin is refused before anything downloads |

The cache's cap counts only unpinned copies, so pins never push opened files out, and opened files
never push pins out. Pinning asks the browser for persistent storage (`navigator.storage.persist()`),
so iOS doesn't clear pinned files when the phone runs short of space.

## Pins

- **A pin is an intent.** It's saved per file path and kept until I remove it, whether or not the
  copy is here yet.
- **States.** `queued` → `downloading` → `ready`, or `failed` with why. A download cut off when the
  app closed reads as `queued` again next time.
- **All or none.** A course pins whole or not at all. A refusal says how much it needs and how much
  is left.
- **Size.** The manifest's size counts until the copy is here, then the size actually stored. An
  Office file is pinned as the copy the viewer opens (the PDF the Mac made of it).
- **New versions.** A pin follows its path. When the Mac syncs a new version, the pin goes back to
  `queued` for the new copy. When the file leaves the folder, its pin goes too.
- **Removing.** Unpinning frees the copies no other pin uses.
- **Ready means checked.** A copy counts as ready only after it's read back from the device and
  its SHA-256 matches the hash in its storage name (`<pin>/blobs/<sha256>.<ext>`). A failed pin
  says why: offline, the download failed, no room, or a copy that didn't match.

## Where it shows

- **Viewer.** The pin button beside Find: Keep offline → downloading → Kept offline, or a warning
  that tries again when tapped.
- **Subject page.** One line under the course's search: keep the course offline, then how many
  of its files are ready. It says "All N files kept offline" only when every one is. With any
  failure it says how many failed, and its sheet lists each file's result, with Try again.
- **File rows.** A small mark beside the size for a pinned file. Holding a row (or right-clicking
  it) opens its menu, whose first action keeps it offline or takes it off.
- **Study's offline meter.** Under the storage meter while files are downloading, failed or only
  partly kept, on one line: "Downloading · 275 of 305" or "Offline · 2 of 3 · 1 failed", and the
  sizes as "336.6 / 397.1 MB". Sizes are the manifest's, so the bar fills as the folder does. Once
  every file is here it goes. Tapped, it lists every pinned file with a Remove button, failed ones first with
  why and a Try again. Its main action is Try all again while any failed, else Remove all, which
  also turns auto-download off so the files don't come straight back.
- **Settings → Auto-download.** Off by default. On, every file in the folder is pinned at once,
  and each one a sync adds as soon as the app sees it. A file removed by hand comes back at the
  next sync while it's on. With the whole folder here, the row says "All N files are on this
  device · size", and tapping that opens the meter's list.

## Removing

The viewer's pin, the course sheet's Remove from offline, and the meter's list all unpin through
`unpinFiles`. It drops the copies only those pins kept, and says how many bytes that freed. A copy
another pin shares stays, and so does every file cached by opening it; those go by the usual
least-recently-opened rule.

The keeper (`src/lib/pinKeeper.ts`) runs from the app shell while there are pins, or auto-download
is on. It follows each new manifest, and downloads what's queued at launch and when the phone comes
back online, trying again what failed for want of a connection. With auto-download on it checks
for the Mac's syncs every minute anywhere in the app (`useManifestStamp`), and pins every file not
yet pinned. When they don't all fit the room left, it pins as many as do, in folder order, and the
rest at a later sync; Data Saver holds it all back. A web app
can't download in the background, so a sync while AcadKit is closed lands when it next opens.

## Accounts

Pins belong to the account that made them. They're saved with its PIN and read back only for it.
Sign-out and a reset clear them with the rest of the device's copies (`clearAccountFromDevice`). A
write begun before a sign-out is dropped, so a slow download can't bring an old account's pins back.
