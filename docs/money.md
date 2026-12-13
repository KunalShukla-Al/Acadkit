# Money

My spending, logged without typing. Every UPI and card payment logs itself from ICICI's text,
one line tells me what I can still spend today, and the habit tracker sees what the habit costs.

## Done means

- A UPI or card payment shows on my iPhone within 2 minutes while the Mac is awake. I type
  nothing.
- A payment is never counted twice. OTPs, offers, balance alerts and "to be debited" notices never
  become spends.
- The month reads "₹X left · ₹Y a day for N days", with the month's rent, autopays and card EMI
  already set aside.
- Moving one entry to a category teaches its merchant: every past and future entry from that
  merchant follows.
- A cash spend takes two taps after the amount.
- No message text leaves the Mac. Only the parsed fields do.

## Decisions

| Question | Decision |
| --- | --- |
| Where it lives | Inside AcadKit at `/money`, opened from a round button beside Today's greeting, next to the tracker's |
| Banks | ICICI only: one savings account (UPI) and its debit card |
| UPI Lite | Not used, so every UPI payment sends a text |
| Cash | No ATM. Each cash spend is logged by hand: the amount, then a category |
| Money in | Every credit counts: UPI from people, NEFT and cash deposits. The month reads in vs out, and a credit from a person can settle a payment I made for them |
| Refunds | Money in from a merchant, taken off that merchant's spending |
| Credit card | Paused until August 2027. Its bill payments (the EMIs) count as spending in a "Card EMI" line. When I use the card again, its own spends count and the bill becomes a transfer |
| Past texts | None. Reading starts at the newest message on the day it's installed |
| Storage | Plain Supabase tables behind my login and row-level security. Only I use AcadKit |
| Budget | One monthly amount from the 1st, covering everything, rent included |
| Monthly payments | Rent, autopays, standing instructions and the card EMI are set aside on the 1st, so "a day" is honest from day one. Autopays are marked monthly automatically; rent with one tap |
| Categories | Food out, Groceries, Travel, Shopping, Bills & subscriptions, Smokes & drinks, People, Study, and Other as the catch-all |
| Habit tracker | Smokes & drinks' weekly spend replaces the tracker's price × count estimate in "Spent", and each week card also shows the week's total spend |
| Lock | Shares the tracker's Face ID lock: with it on, Money asks too, and one unlock opens both |
| Extras | Upcoming autopays, a subscriptions list, an over-pace nudge and a Sunday summary |
| Look | Three directions built on the real page; I pick one |
| Mac | Awake most of the day, so the Mac reads the texts and the iPhone runs nothing. Text Message Forwarding is on |

## How a payment travels

1. ICICI texts my iPhone.
2. Text Message Forwarding copies the text into Messages on the Mac.
3. Every minute a launch agent reads new messages from `~/Library/Messages/chat.db`. `/bin/bash`
   runs `/usr/bin/sqlite3` read-only, from the last message id it saw. On this Mac only Apple
   binaries started by bash get Full Disk Access, so node never opens the database itself.
4. Node takes each message's text, from `text` or from the `attributedBody` blob where macOS leaves
   `text` empty. It keeps ICICI's messages and parses each one.
5. The parsed entries go to Supabase, keyed on the payment reference, so a repeat is a no-op.
6. An ICICI text that matches no known template, payment or not, stays in a file on the Mac, and my
   phone gets one notification saying when it arrived, so I can find it in Messages. The text
   itself never leaves the Mac; the parser learns it from that file.
7. The phone picks the entries up on its next refresh. Notifications go out through AcadKit's
   existing push.

## ICICI's texts

Senders vary in prefix and suffix (`AX-`, `AD-`, `BP-`, `CP-`, `TX-`, `VM-` with `ICICIT-S` or
`ICICIT-T`), so the reader matches `ICICIT`. Amounts come as `Rs 60.00`, `Rs. 2,003.60` and
`INR 1,50,000.00`; dates as `30-Nov-26`, `01-DEC-26` and `02/12/2026`. Balances appear in some texts
and are never kept.

| Text (names, numbers and balances replaced) | Becomes | Key |
| --- | --- | --- |
| `ICICI Bank Acct XX… debited for Rs 647.69 on 30-Nov-26; <payee> credited. UPI:<12 digits>. Call … for dispute. …` | a UPI spend. The payee is a business, a person or a UPI handle, cut short by ICICI | the UPI reference |
| `Rs 139.00 successfully debited from ICICI Bank XX… on 30-Nov-26 towards <merchant> via UPI AutoPay mandate . RRN: <12 digits>` | a monthly spend | the RRN |
| `Rs. 2,003.60 debited from ICICI Bank Acc XX… on 09-Dec-26 VSI*<MERCHANT> . Bal Rs. … If not you call …` | an online card spend | the message |
| `We have successfully processed payment of INR 75.00 to Merchant <name>, as per Standing Instruction <id> on 02/12/2026 for ICICI Bank Debit Card ….` | a monthly card spend | the instruction id + date |
| `ICICI Bank Acc XX… debited Rs. 17,857.86 on 01-Dec-26 InfoBIL*INFT*<code>.Avl Bal Rs. …` | a bill payment; a Card EMI when the next text confirms it | the message |
| `Dear Customer, Payment of INR 17,857.86 has been received on your ICICI Bank Credit Card Account … on 01-DEC-26.` | marks that day's bill payment of the same amount as Card EMI | |
| `Dear Customer, Acct XX… is credited with Rs 3200.00 on 28-Nov-26 from <NAME>. UPI:<12 digits>-ICICI Bank.` | money in from a person | the UPI reference |
| `ICICI Bank Account XX… credited:Rs. 1,50,000.00 on 25-Nov-26. Info NEFT-<ref>-<name>. Available Balance is Rs. …` | money in by NEFT | the NEFT reference |
| `Your ICICI Bank Account XX… credited:Rs. 500.00 on 25-Nov-26. Info CAM*<code>*CA. Available Balance is Rs. …` | money in, a cash deposit | the message |
| `Payment of INR 75.00 towards Merchant <name> to be debited from ICICI Bank Debit Card …, as per Standing Instruction <id>, is due by 02/12/2026.` | an upcoming payment, not a spend | the instruction id + due date |
| `We have activated Standing Instruction on ICICI Bank Debit Card …. Merchant: <name>, Maximum Amount: INR 3399.00, Frequency: <as presented, annual>, Start Date: …, End Date: …, Mandate ID: <id>.` | a subscription, not a spend | the mandate id |
| UPI AutoPay set-up (`… Autopay for <merchant>, UPI Mandate, … Mandate Number …`) | a subscription, not a spend | the mandate number |
| Credit card statements, OTPs, offers, balance alerts | nothing | |

"The message" means the text's own id in Messages, for texts that carry no payment reference: several
cash deposits on one day share the same `CAM` code.

Still to see: a refund, the UPI AutoPay set-up text in full, and a credit card spend (from August
2027). When one arrives, it goes to the "couldn't read" file and I get the notification.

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
| `money_entries` | `at`, `amount_paise`, `direction` (out or in), `kind` (UPI, card, bill, NEFT, cash deposit, cash), `merchant`, `category`, `monthly`, `settles` (the payment a credit pays back), `source` (text or manual), `ref` (unique per user), `note` |
| `money_upcoming` | payments announced but not yet taken: `due`, `amount_paise`, `merchant`, `ref` |
| `money_subscriptions` | standing instructions and UPI mandates: `merchant`, `max_paise`, `frequency`, `starts`, `ends`, `ref` |
| `money_rules` | merchant → category, and whether it's monthly (rent) |
| `money_settings` | the monthly budget, the categories in use |
| `~/.config/acadkit/money/cursor.json` | the last message id read (Mac only) |
| `~/.config/acadkit/money/unread.jsonl` | ICICI texts that matched no template (Mac only) |

The account export, import and reset cover the Money tables like the rest of my data.

## The numbers

- **Spent this month** is money out from the 1st to today, less refunds. Rent and the card EMI
  count.
- **Set aside** is each monthly payment not yet paid this month: the announced amount where a
  "to be debited" text gave one, else last month's.
- **Left** is the budget, less spent, less set aside.
- **A day** is left ÷ the days remaining, today included.
- **In vs out** is every credit against every spend, this month.
- **Over pace** is today's spend, monthly payments excluded, passing what "a day" allowed this
  morning. The nudge goes out once that day, at the moment a payment crosses it.
- **Sunday summary**, at 20:00: the week's spend, against the week before, and the biggest category.
- **Subscriptions** are the standing instructions, UPI mandates and payments marked monthly, each
  with its monthly cost and next due date.

## Build order, one PR each

1. Parser for ICICI's templates, tested on masked copies of real texts.
2. Mac reader: the `chat.db` query, `attributedBody` decoding and the cursor, tested on a fixture
   database. Installed by `npm run mac:install`, with a Full Disk Access check.
3. Tables, row-level security, upload with dedupe, and the mock API for end-to-end tests.
4. The Money page, plain: entries by day, cash quick add on the number pad, recategorising,
   merchant rules, the button beside the greeting, and the shared lock.
5. Budget, monthly payments set aside, upcoming payments and the subscriptions list.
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
- Numbers: a known month with known entries, rent and upcoming autopays gives known "left" and "a
  day".
- Card EMI: a bill payment followed by the card's "payment received" text becomes one Card EMI
  spend, never two entries.
- Nudge: a payment that crosses today's pace sends one notification, and a second one that day
  sends none.
- End to end: a fixture `chat.db` and an agent run show the entry on `/money`, and recategorising
  it moves its merchant's other entries too.
- Unknown text: an ICICI text that matches nothing becomes no entry, lands in the file, and sends
  one notification that carries no message text.
- Privacy: no uploaded row or notification carries message text.
