# 0005. An assistant I choose may read AcadKit

- Status: accepted, 18 Dec 2026
- Changes: [0002, AI stays local](0002-ai-stays-local.md), for this one case
- Brings back: the token of [0003](0003-tokens-for-what-reads-acadkit-without-signing-in.md)
- Covers: `supabase/functions/connect`, migration 082, [docs/connector.md](../connector.md)

## The problem

I use Muse, Meta's assistant, through the day. It can't see my timetable, attendance, marks, plan or
notes, so I retype them to ask about them. Everything AcadKit does with a model runs on my Mac (0002),
and Muse runs on Meta's servers.

## What I chose

One read-only edge function that an assistant calls with a key I make and can turn off:

- **AcadKit still calls no model API.** It answers when asked. What an assistant reads then goes to
  the company behind it, and Settings says so before it makes the key.
- **It only reads.** No tool writes, and the reader it uses has no method that could.
- **The key is `feed_tokens`' (047)**: made by the database, one per account, deleted to turn it off,
  counted by `feed_use` (052). It travels in a header and never in an address, which 0003's could.
- **Money has its own switch**, off for every new key (migration 082). My payments name other people,
  and an assistant rarely needs them.
- **The tracker stays out**, because it never leaves the phone.
- **MCP through its official package**, because it's what assistants speak, and plain web addresses
  beside it for one that doesn't.

## Why not the alternatives

- **Muse reading my Google Drive or calendar**: it would see files, not attendance, targets or what's
  ticked, and I'd keep a second copy of everything.
- **Signing the assistant in as me**: a session can write and can't be limited to reading.
- **OAuth**: it suits many users and many apps. Here both are one, and a key is simpler to check and
  to turn off.

## What it costs

- **Whoever holds the key reads nearly everything**: marks, attendance, notes. It skips two-step
  sign-in too, as any key does. Settings shows when it was last used.
- **Meta keeps what Muse reads** under its own terms, and turning the key off doesn't take that back.
- **The function is the boundary**, not row-level security, so its handler and tools are tested on
  their own, and what it may read is one file.
