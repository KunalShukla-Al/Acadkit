# The assistant connector

An AI assistant I use elsewhere, such as Muse, can answer from my AcadKit: "what do I have
tomorrow", "can I skip OS", "explain this from my notes". It reads through one edge function,
`supabase/functions/connect`, with a key I make in Settings → Assistant. It can't change anything.
The decision is [ADR 0005](adr/0005-an-assistant-may-read-acadkit.md).

## Setting it up in Muse

1. Settings → Assistant → Make a key.
2. Copy the message and send it to Muse in a new chat. It holds the address, never the key.
3. When Muse opens its secure box for the key, copy the key and paste it there.

Meta's help page says Muse can create a custom connector and keeps its key in a secure store. It
doesn't say which protocols one may use, so the message offers MCP first and plain addresses second.

## Two ways in

| | Address | For |
| --- | --- | --- |
| MCP | `POST /functions/v1/connect` | An assistant that speaks the Model Context Protocol: streamable HTTP, stateless, the 2026-07-28 revision and the 2025 ones |
| Plain web | `GET /functions/v1/connect/<tool>?…` | One that only calls web addresses, described by `/openapi.json`, which needs no key |

Both run the same tools. The key comes as `Authorization: Bearer …` or `X-Api-Key: …`. One in the
address is ignored, because logs keep addresses.

## Tools

| Tool | Reads |
| --- | --- |
| `today` | A day's classes, what can be skipped, tests within a week, and the plan for it |
| `timetable` | Each Day Order's classes, the next class days, holidays |
| `tests_and_deadlines` | Deadlines, the plan's tests, the college's test windows |
| `attendance` | Each subject's percentage, skips now and by the semester's end, recent absences |
| `marks` | Marks, target grades, what each test left needs, the predicted SGPA |
| `past_results` | Past semesters and the CGPA |
| `study_plan` | The Run-up, day by day, with what's ticked |
| `search_notes` | Passages inside every file, by meaning and by words |
| `list_files`, `read_file` | The study folder, a file's text by page, and a link to the original that lasts 10 minutes |
| `syllabus` | Units, topics, what's done, the lecture videos |
| `exam_priorities`, `past_questions` | The Desk: what each test is likely to ask, and the questions with their answers |
| `classroom_posts` | Classroom's materials |
| `money` | A month's spending, the budget and what's coming up, only while "Let it read Money" is on |

The numbers come from `packages/core`, the code the app runs, so the two can't disagree.

**The tracker isn't there and can't be.** Its entries never leave the phone.

## How it works

- `handler.ts` checks the key and routes the request. `feed_use` (migration 052) finds the key's
  account, refuses one whose PIN changed hands, stamps when it was used and counts it: 60 requests
  a minute.
- `reader.ts` is all it can read. It uses the service role, so the function is the boundary, not
  row-level security: the PIN is fixed when the reader is made, and it has no method that writes.
- `college.ts`, `plan.ts`, `study.ts` and `money.ts` are the tools; `args.ts` checks what each takes.
- A refusal ("No subject matches …") reaches the assistant in words. A failure reaches only the log.
- A search waits 8 seconds for the model, then answers by words alone. A cold start loads the model
  after the answer has gone, so the next search has it.

## Checking it

- `npx vitest run supabase/functions/connect` runs the handler with the official MCP client against
  an invented account (`fake.ts`).
- `supabase functions serve` runs it on Supabase's own runtime, against the local database.
- After a deploy, `curl <project>/functions/v1/connect/openapi.json` answers without a key, and
  `/today` without one gives 401.
