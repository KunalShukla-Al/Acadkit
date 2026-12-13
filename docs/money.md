# Money

My spending, logged without typing. Every UPI and card payment logs itself from ICICI's text,
one line tells me what I can still spend today, and the habit tracker sees what the habit costs.

## Done means

- A UPI or card payment shows on my iPhone within 2 minutes while the Mac is awake. I type
  nothing.
- A payment is never counted twice. OTPs, offers, balance alerts and "to be debited" notices never
  become spends.
- The month reads "₹X left · ₹Y a day for N days", with upcoming autopays already taken out.
- Moving one entry to a category teaches its merchant: every past and future entry from that
  merchant follows.
- Cash that didn't come from an ATM takes two taps after the amount.
- No message text leaves the Mac. Only the parsed fields do.

## Decisions

| Question | Decision |
| --- | --- |
| Where it lives | Inside AcadKit at `/money`, opened from a round button beside Today's greeting, next to the tracker's |
| Banks | ICICI only: one savings account (UPI) and its debit card |
| UPI Lite | Not used, so every UPI payment sends a text |
| ATM cash | A withdrawal counts as spent, in its own "ATM cash" line |
| Money in | Tracked: credits show as money in, the month reads in vs out, and a credit from a person can settle a payment I made for them |
| Refunds | Money in from a merchant, taken off that merchant's spending |
| Past texts | None. Reading starts at the newest message on the day it's installed |
| Storage | Plain Supabase tables behind my login and row-level security. Only I use AcadKit |
| Budget | One monthly amount, months from the 1st |
| Categories | Food out, Groceries, Travel, Shopping, Bills & subscriptions, Smokes & drinks, People, Study, and Other as the catch-all |
| Habit tracker | Smokes & drinks' weekly spend replaces the tracker's price × count estimate in "Spent", and each week card also shows the week's total spend |
| Lock | Shares the tracker's Face ID lock: with it on, Money asks too, and one unlock opens both |
| Extras | Upcoming autopays, a subscriptions list, an over-pace nudge and a Sunday summary |
| Look | Three directions built on the real page; I pick one |
| Mac | Awake most of the day, so the Mac reads the texts and the iPhone runs nothing |

## How a payment travels

1. ICICI texts my iPhone.
2. Text Message Forwarding copies the text into Messages on the Mac.
3. Every minute a launch agent reads new messages from `~/Library/Messages/chat.db`. `/bin/bash`
   runs `/usr/bin/sqlite3` read-only, from the last message id it saw. On this Mac only Apple
   binaries started by bash get Full Disk Access, so node never opens the database itself.
4. Node takes each message's text, from `text` or from the `attributedBody` blob where macOS leaves
   `text` empty. It keeps ICICI's messages and parses each one.
5. The parsed entries go to Supabase, keyed on the payment reference, so a repeat is a no-op. A text
   that looks like a payment but doesn't parse stays in a file on the Mac, and the app shows only
   how many there are.
6. The phone picks the entries up on its next refresh. A nudge, when one is due, goes out through
   AcadKit's existing push.

## ICICI's texts

Senders vary in prefix and suffix (`AX-ICICIT-S`, `AD-ICICIT-S`, `BP-ICICIT-T`), so the reader
matches `ICICIT` in the middle.

| Text | Becomes | Key |
| --- | --- | --- |
| `ICICI Bank Acct XX… debited for Rs 60.00 on 11-Dec-26; <payee> credited. UPI:<12 digits>. …` | a UPI spend to `<payee>` (ICICI cuts long names short) | the UPI reference |
| `We have successfully processed payment of INR 75.00 to Merchant <name>, as per Standing Instruction <id> on 02/12/2026 for ICICI Bank Debit Card ….` | a card spend, marked recurring | the instruction id + date |
| `Payment of INR 75.00 towards Merchant <name> to be debited from ICICI Bank Debit Card …, as per Standing Instruction <id>, is due by 02/12/2026.` | an upcoming autopay, not a spend | the instruction id + due date |
| UPI autopay (Spotify), card spends, credits, refunds, ATM withdrawals | still needed: one real text of each | |

## Choices

| Choice | Why |
| --- | --- |
| The Mac reads the texts | The Mac already does AcadKit's private work ([ADR 0001](adr/0001-the-mac-is-the-brain.md)) and has the agents, Full Disk Access and the Supabase key. It's awake most of the day. |
| Rules, no AI in version 1 | ICICI's texts follow fixed templates. Rules are exact, instant and testable. A local model can take the leftovers later ([ADR 0002](adr/0002-ai-stays-local.md)). |
| Amounts in whole paise | No rounding errors in totals. |
| Categories by merchant | One tap teaches a merchant. Seeded keywords cover the common ones (Zomato and Swiggy are Food out; Uber, Rapido and IRCTC are Travel). |
| The tracker reads Money, never the reverse | The tracker stays on the device. It reads Money's numbers from the phone's cache, and nothing of the tracker goes up. |

## Data

| Table or file | Holds |
| --- | --- |
| `money_entries` | `at`, `amount_paise`, `direction` (out or in), `kind` (UPI, card, ATM, bank transfer, cash), `merchant`, `category`, `recurring`, `settles` (the payment a credit pays back), `source` (text or manual), `ref` (unique per user), `note` |
| `money_upcoming` | autopays announced but not yet taken: `due`, `amount_paise`, `merchant`, `ref` |
| `money_rules` | merchant → category |
| `money_settings` | the monthly budget, the categories in use |
| `~/.config/acadkit/money/cursor.json` | the last message id read (Mac only) |
| `~/.config/acadkit/money/unread.jsonl` | texts that looked like payments but didn't parse (Mac only) |

The account export, import and reset cover the Money tables like the rest of my data.

## The numbers

- **Spent this month** is money out from the 1st to today, less refunds.
- **Left** is the budget, less spent, less the upcoming autopays due this month.
- **A day** is left ÷ the days remaining, today included.
- **Over pace** is today's spend passing today's share of what's left. The nudge goes out once that
  day, at the moment a payment crosses it.
- **Sunday summary**, at 20:00: the week's spend, against the week before, and the biggest category.
- **Subscriptions** are payments marked recurring, grouped by merchant, with each one's monthly
  cost and next due date.

## Build order, one PR each

1. Parser for ICICI's templates, tested on masked copies of real texts.
2. Mac reader: the `chat.db` query, `attributedBody` decoding and the cursor, tested on a fixture
   database. Installed by `npm run mac:install`, with a Full Disk Access check.
3. Tables, row-level security, upload with dedupe, and the mock API for end-to-end tests.
4. The Money page, plain: entries by day, cash quick add on the number pad, recategorising,
   merchant rules, the button beside the greeting, and the shared lock.
5. Budget, upcoming autopays and the subscriptions list.
6. Money in: credits, refunds, and settling a payment.
7. The over-pace nudge and the Sunday summary.
8. Tracker link. This needs the tracker (#131) merged first.
9. Design: three directions on the real page, I pick one, then the polish pass.
10. One real payment, end to end, on the Mac and the iPhone.

## Tests that prove it

- Parser: each ICICI template becomes the right entry, and a notice, an OTP that mentions an
  amount, a balance alert and an offer become nothing.
- Dedupe: the same reference twice gives one entry, and re-reading the same messages adds nothing.
- Decoder: a real `attributedBody` blob gives the right text.
- Numbers: a known month with known entries and upcoming autopays gives known "left" and "a day".
- Nudge: a payment that crosses today's pace sends one notification, and a second one that day
  sends none.
- End to end: a fixture `chat.db` and an agent run show the entry on `/money`, and recategorising
  it moves its merchant's other entries too.
- Privacy: no uploaded row carries message text.
