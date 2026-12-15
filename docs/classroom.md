# Classroom

Google Classroom tells me about new work by email, and I delete most of those emails. My Mac reads
each one within 2 minutes of it arriving, so a deadline reaches AcadKit before I clear it away.

## Done means

- A new assignment or question with a due date shows on Today as a suggested deadline within
  2 minutes while the Mac is awake.
- An announcement that dates a test ("CT-1 on 25 Jan at 10 AM") shows as a suggested exam the same
  way.
- An email I delete still gets read, from whichever mailbox Mail has it in.
- A new material shows on its subject's page in Study under "From Classroom", as a link into
  Classroom (the Classroom app on an iPhone).
- Every Classroom post, announcements too, is kept on the Mac in `posts.jsonl`.
- No email text leaves the Mac. Only the suggestion's fields do: course code, title, due date,
  class name and the due line it was read from. A material sends its title, class, course code,
  when it was posted and its link.

## How it works

1. Mail on the Mac has my college Gmail and stays open, hidden.
2. `com.acadkit.classroom` runs `scripts/mac/classroom.sh` every 2 minutes. Full Disk Access
   reaches bash and the Apple tools it starts, never node. So sqlite3 finds emails from
   `@classroom.google.com` in Mail's index, past the cursor and in any mailbox, and cp copies
   each one into `~/.config/acadkit/classroom` (`scripts/mac/mail-store.sh`, shared with Money).
3. `scripts/classroom.mjs` reads what was copied (`scripts/lib/classroom.mjs`), sends the
   suggestions, keeps each post and moves the cursor. The copies go once read.

The first run starts after the newest email, so no past posts are read.

## Reading an email

| Part | Where it's read from |
| --- | --- |
| Kind and title | The subject: `New assignment: "Lab 3 record"`. Also question, material, announcement |
| Class | The body, between "Notification settings" and "New assignment" |
| Course code | One in the class name, else the one subject of mine the class name holds, else one in the body |
| Due | The first "Due …" that reads as a date: "Jan 15, 11:59 PM", "15 Jan", "tomorrow". With no time it's 11:59 PM; with no year, the next one on or after the email |
| Type | Lab when the title says lab, experiment or record, else assignment |
| Test | In an announcement: a test named the way SRM does (Cycle Test 1, CT-1, FT-II, Quiz 2, Model exam, viva) with a date within the next 160 characters: "25 Jan", "January 28th", "25/01", "30.01.2027", "tomorrow", "on Monday". The body first, then the subject line. 9:30 AM unless a time follows |

A test suggestion is an exam named as the announcement names it ("CT-1"). A date already past, or
one the words before it give to marks, results or answer sheets ("CT-1 marks on 20 Jan"), suggests
nothing. A time such as "10.10 am" is never read as a date. An email whose subject is in no shape
seen before is kept as `other`, and suggests a test only when its body dates one.

## Materials

- A `New material` email becomes a row in `classroom_posts` (migration 079), one per Message-ID.
- The link is the first classroom.google.com page of a class (`/c/…`) among the email's links,
  the HTML's hrefs or the URLs written in the text, found inside a redirect too. Its query
  string, which only tracks, is dropped. A material with no such link shows its title alone.
- The subject's page shows the newest five, and Show all opens the rest. Hiding one deletes its
  row; the email is never read again, so it stays hidden.
- Reset clears them. Export leaves them out: they're links to Classroom, which keeps the posts.

## Suggestions

- Each one is keyed by subject, title and day, like the weekly scan's, so one found twice is one
  suggestion. An added or dismissed one stays as I left it.
- Its source starts "Classroom email", which the weekly scan never withdraws.
- A second copy of an email (Gmail's All Mail, or the Bin after I delete it) is read once, by
  its Message-ID.

## When it can't read

| What happens | What I see | What it does |
| --- | --- | --- |
| Mail is closed to bash | Study's Mac line: "Mail is closed to /bin/bash" | Nothing until Full Disk Access is on |
| Mail hasn't written an email's file yet | Nothing | Waits up to a day for it |
| Supabase fails | Study's Mac line | Keeps the cursor, so the next run reads it again |

Setup: `npm run mac:install`. Log: `~/Library/Logs/AcadKit/classroom.log`.
