# Money

My spending, logged without typing. Every payment logs itself from ICICI's texts, emails and statements, one
line tells me what I can still spend today, and the habit tracker sees what the habit costs.

## Done means

- A payment with a text or email shows on my iPhone within 2 minutes while the Mac is awake.
- A payment that arrives by text, email and statement counts once. OTPs, offers, notices and "to
  be debited" texts never become spends.
- The month reads "₹X left · ₹Y a day for N days", with rent, autopays and EMIs already set aside
  and one-offs kept outside.
- Moving one entry to a category teaches its merchant, under every spelling ICICI uses for it.
- A payment I log by hand takes three taps after the amount, and the bank's record of it later
  fills it in instead of adding a second one.
- No message, email or statement text leaves the Mac. Only the parsed fields do.

## Decisions

| Question | Decision |
| --- | --- |
| Where it lives | Inside AcadKit at `/money`, opened from a round button beside Today's greeting, next to the tracker's |
| Accounts | ICICI only: the savings account (UPI, debit card, bill pay) and the credit card |
| Sources | ICICI's texts; ICICI's alert emails, through Mail on the Mac; statements I download |
| Emails | From 7 Jan 2027 ICICI emails, and no longer texts, payments of ₹500 or less: 7 in 10 of mine. The Gmail that gets ICICI's emails is added to Mail on the Mac, and Mail stays open, hidden |
| Statements | An iMobile statement PDF landing in Downloads adds only what texts and emails missed: small Google Pay payments, bank charges, interest, a lost text. The PDF stays where it is. A notification on Sunday morning asks for the week's |
| Google Pay | From 7 Jan 2027 a Google Pay payment of ₹500 or less gets no text and no email: ICICI emails only iMobile's UPI payments. I keep Google Pay, log most small payments by hand, and the Sunday statement fills in the rest |
| UPI Lite | Not used |
| Logged by hand | Cash, and small Google Pay payments: the amount, a category, then cash or UPI. A UPI payment logged by hand is a placeholder: the first text, email or statement row with the same amount within a day takes its place and keeps its category and note. Cash never matches, since no bank record has it. No ATM |
| Money in | Every credit counts: UPI, NEFT, RTGS, cash deposits and interest |
| Refunds | A UPI reversal cancels the payment it names. Money in from a merchant comes off that merchant's spending |
| Transfers | Money sent to a bank account (IMPS, NEFT) and cash taken out at a branch show in a Transfers line, outside spent and the budget. One tap turns a transfer into a spend |
| One-offs | One tap marks any payment one-off, and anything over ₹15,000 asks once. A one-off counts in spent and sits outside the budget |
| People | Each person shows a running balance: what I paid them, less what they sent me. A credit can still settle one payment. ICICI spells a person differently each way, so one tap merges two names |
| EMIs | Credit card bill payments and loan EMIs count as spending in an EMIs line |
| Credit card | Paused until August 2027. A "card in use" setting, off for now and under Budget, makes the card's own spends count and its bill a transfer. A card spend while it's off sends a notification to switch it |
| Bank charges | Spending, in a Charges line, from statements: declined-payment fees, low-balance fees, deposit fees |
| Past texts | None imported. Reading starts at the newest message on the day it's installed |
| Storage | Plain Supabase tables behind my login and row-level security. Balances are never kept |
| Budget | One monthly amount from the 1st, covering everything but one-offs and transfers, rent included |
| Monthly payments | Rent, autopays, standing instructions and EMIs are set aside on the 1st, so "a day" is honest from day one. Autopays are marked monthly automatically; rent with one tap |
| Goals | A name, a target and an amount each month. The amount is set aside on the 1st like a monthly payment, so it comes off what's left and "a day", until the goal reaches its target. Changing the amount keeps what it saved and goes on from that month. They're a list on the settings row (migration 080), and the pace nudge counts them too |
| Categories | Food out, Groceries, Travel, Shopping, Bills & subscriptions, Smokes & drinks, People, Study, and Other as the catch-all |
| Habit tracker | Smokes & drinks' weekly spend replaces the tracker's price × count estimate in "Spent", and each week card also shows the week's total spend. The tracker reads them from Money's entries already on the phone and makes no request; the prices still count weeks before Money |
| Lock | Shares the tracker's Face ID lock: with it on, Money asks too, and one unlock opens both |
| Extras | Upcoming payments, a subscriptions list, an over-pace nudge and a Sunday summary |
| Look | The ledger, picked from three built on the real page: what's left and a day's share on one line, a bar of the budget split into spent, set aside and left, and each day as a passbook block where a filled dot marks what counts |
| Unknown wording | An ICICI text or email that matches no template stays on the Mac. A small model on the Mac reads it, and a payment the message bears out waits under "To confirm" in Money, with a notification. Anything else gets a notification saying when it arrived. The parser learns it from there |

## How a payment travels

1. ICICI texts my iPhone, and Text Message Forwarding copies the text into Messages on the Mac.
   ICICI emails go to Gmail, and Mail on the Mac downloads them.
2. Every minute a launch agent reads what's new since its cursor: messages from
   `~/Library/Messages/chat.db` and ICICI's emails from Mail's store in `~/Library/Mail`. On this
   Mac only Apple binaries started by `/bin/bash` get Full Disk Access, so bash runs
   `/usr/bin/sqlite3` read-only and node never opens either store itself. Bash also copies each new
   email into `~/.config/acadkit/money` for node, which deletes the copy once read. If Mail isn't
   running, the agent opens it hidden.
3. Node takes each text, from `text` or from the `attributedBody` blob where macOS leaves `text`
   empty, and each email's subject and body, and parses them.
4. The parsed entries go to Supabase, keyed on the payment reference, so a repeat from any source
   is a no-op. Where a source carries no reference, the key is the account, direction, day, amount
   and the merchant's first 8 letters: a text cuts `APPLESERVIC` to `APPLESERV`. A text that names
   a bill pay or a card bill paid by net banking renames that entry, whichever arrives first.
5. A statement PDF in Downloads is read the same way. Each row that matches no entry, by UPI
   reference or by amount within a day, becomes one.
6. Anything from ICICI that matches no template stays in a file on the Mac. A text or email goes
   to the local model next ([below](#the-local-model)). A payment it proposes waits in Money for a
   tap; for anything else my phone gets one notification with the time it arrived.
7. The phone picks the entries up on its next refresh. Notifications go out through AcadKit's
   existing push.

## ICICI's texts

I read every ICICI text on the Mac once (Feb 2025 to Dec 2026, 1,982 texts) to learn these
templates, and checked them against six months of statements. Since my phone was set up in July
2026, every payment on the statement had a text, apart from charges, interest and ₹2–₹5 card-check
refunds.

Senders are `ICICIT` or `ICICIO`, with a prefix (`AD-`, `AX-`, `JD-`, `VM-`, …) and sometimes `-S`
or `-T`, so the reader matches `ICICI`. Amounts come as `Rs 60.00`, `Rs. 2,003.60` and
`INR 1,50,000.00`; dates as `30-Nov-26`, `01-DEC-26` and `02/12/2026`. Names, references and
balances below are replaced.

### Spends

| Text | Becomes | Key |
| --- | --- | --- |
| `ICICI Bank Acct XX… debited for Rs 647.69 on 30-Nov-26; <payee> credited. UPI:<ref>. …` | a UPI payment. The payee is a business, a person or a UPI handle, cut short by ICICI | UPI ref |
| `Rs. 2,003.60 debited from ICICI Bank Acc XX… on 09-Dec-26 VIN*<MERCHANT> . Bal Rs. …` | a debit card payment (`VIN`), or a standing instruction (`VSI`) | message |
| `Rs 139.00 successfully debited from ICICI Bank XX… on … towards <merchant> via UPI AutoPay mandate . RRN: <ref>`, and two older wordings ending `… Mandate AutoPay Retrieval Ref No.<ref>` and `… AutoPay, RRN <ref>-ICICI Bank.` | an autopay, monthly | RRN |
| `We have successfully processed payment of INR 75.00 to Merchant <name>, as per Standing Instruction <id> on 02/12/2026 …`, and an older `Dear Customer, we have successfully processed the payment of …` | names that day's `VSI*` debit: the same payment, never a second one | |
| `ICICI Bank Acc XX… debited Rs. 532.18 on 01-Dec-26 InfoBIL*BPAY*<code>.Avl Bal Rs. …` | a bill, named by the `<biller> bill of Rs … paid on …` text that follows | message |
| `… InfoBIL*INFT*<code> …` | a transfer; an EMI when `Payment of INR … has been received on your ICICI Bank Credit Card …` follows that day | message |
| `… InfoBIL*Consumer …` | a loan EMI | message |
| `ICICI Bank Acct XX… debited with Rs … on … & Acct XX… credited.IMPS:<ref>.` | a transfer | IMPS ref |
| `… InfoCASH PAID:SEL …`, with `… InfoTDS on Cash W …` | a transfer, and its tax as a charge | message |

### Money in

| Text | Becomes | Key |
| --- | --- | --- |
| `Dear Customer, Acct XX… is credited with Rs 3200.00 on 28-Nov-26 from <NAME>. UPI:<ref>-ICICI Bank.` | money in from a person, or a refund from a merchant | UPI ref |
| `ICICI Bank Account XX… credited:Rs. … on … Info <NEFT-…, RTGS-…, CAM*…, BY CASH -<branch>, VISA REF <merchant>>. Available Balance …` | money in by NEFT or RTGS, a cash deposit, or a card refund | NEFT or RTGS ref, else message |
| `Dear Customer, your ICICI Bank Account XXX… has been credited with Rs 70.00 on … as reversal of transaction with UPI: <ref>.` | cancels the payment with that ref | UPI ref |

### Credit card

| Text | Becomes | Key |
| --- | --- | --- |
| `ICICI Bank Credit Card XX… debited for INR 50.00 on … for UPI-<ref>-<merchant>. …` | a card spend | UPI ref |
| `Rs … spent on ICICI Bank Card XX… on … at <MERCHANT>. Avl Lmt …`, and `INR … spent using ICICI Bank Card XX… on … on <merchant>. …` | a card spend | message |
| `Reversal of Rs … credited to ICICI Bank Credit Card …`, `UPI-<ref>-<merchant> refund of Rs … credited to your ICICI Bank Credit Card …` | a card refund | message |

### Notices, never spends

| Text | Becomes |
| --- | --- |
| `… will be debited for Rs … on … towards Autopay for <merchant>, … Mandate …`; `Payment of INR … towards Merchant <name> to be debited … is due by …`; `<biller> bill of Rs … is due on …`; `EMI of Rs … is due on …` | an upcoming payment |
| `We have activated Standing Instruction … Merchant: <name>, Maximum Amount: …, Frequency: …`; `Your AutoPay mandate with <MONTHLY, YEARLY, ASPRESENTED> is successfully created towards <merchant> …` | a subscription |
| `… Standing Instruction … has been cancelled`, `… has been paused`, `… AutoPay mandate is successfully revoked towards <merchant> …` | the end of a subscription |
| OTPs, collect requests, declines, statements, balance notices, payees added, logins, card delivery, EMI conversions | nothing |

## ICICI's emails and statements

- Emails: ICICI emails debit and credit card use, standing instructions, payments made in iMobile
  (UPI, IMPS, NEFT), cash deposits and interest. The email's transaction ID is the same 12-digit
  reference the text carries. A UPI payment made through Google Pay gets no email, so from 7 Jan
  2027 one of ₹500 or less has no text and no email, and shows up only from a statement.
- Statements: rows are `S No`, date, remarks, withdrawal, deposit and balance. Remarks carry the UPI
  reference (`UPI/<name>/<handle>/…/<bank>/<ref>/…`), the card code (`VIN/…`, `VSI/…`) or the charge
  (`POSDEC CHG`, `MABchgs`, `CashDep Chgs`, `Int.Pd`). The balance column is read only to check
  that the rows parsed whole: a statement whose balances don't follow adds nothing.
- The Mac reads an `OpTransactionHistory*.pdf` saved to Downloads after Money started, and adds
  only rows from the day it started (`since` in `cursor.json`). A row with a reference dedupes by
  key; one without is a copy when a stored payment has its account, direction and amount within a
  day. A UPI payment logged by hand is filled in by the first text, email or statement row of its
  amount within a day, and logging one whose record is already in files that record instead.

## Choices

| Choice | Why |
| --- | --- |
| The Mac reads everything | The Mac already does AcadKit's private work ([ADR 0001](adr/0001-the-mac-is-the-brain.md)) and has the agents, Full Disk Access and the Supabase key. It's awake most of the day. |
| Mail, not the Gmail API | Nothing new to sign in to and no token to lapse. Mail only has to stay open. |
| Rules first, a model for the leftovers | ICICI's texts follow fixed templates. Rules are exact, instant and testable, so they read everything they can. The local model only proposes, and only what the message bears out ([ADR 0002](adr/0002-ai-stays-local.md)). |
| Amounts in whole paise | No rounding errors in totals. |
| Merchants by normalised name | ICICI writes one merchant many ways (`ZEPTO`, `ZEPTO MAR`, `ZEPTO MARKETPLA`, `VIN*Zepto`). Rules match the normalised name, so one tap covers every spelling. Seeded rules cover the common ones: Blinkit, Zepto and Instamart are Groceries; Zomato, Swiggy and District are Food out; IRCTC, ConfirmTkt and MakeMyTrip are Travel. |
| The tracker reads Money, never the reverse | The tracker stays on the device. It reads Money's numbers from the phone's cache, and nothing of the tracker goes up. |

## Data

| Table or file | Holds |
| --- | --- |
| `money_entries` | one row per payment: `key` (unique per user), `account` (savings, credit card, or cash for the wallet), `direction` (out or in), `kind` (UPI, card, autopay, standing instruction, bill, EMI, transfer, cash, deposit, interest, charge, refund), `date`, `amount_paise`, `party` (as ICICI writes it), `reverses`, `source` (text, email, statement or manual), `category`, `monthly`, `one_off`, `settles` (the payment a credit pays back), `note`, `logged_at` |
| `money_rules` | what one tap teaches about a name, under every spelling that starts the same: its category, whether it's monthly (rent), and the person it is. Two spellings of one person share the name, and so one balance |
| `money_upcoming` | payments announced but not yet taken: `due`, `amount_paise`, `party`, keyed like an entry |
| `money_subscriptions` | standing instructions and mandates: `party`, `currency`, `max_amount`, `frequency`, `starts`, `ends`, `ended_on`, `ref` |
| `money_settings` | the monthly budget, the categories in use, whether the credit card is in use |
| `~/.config/acadkit/money/cursor.json` | the last message and email read, emails Mail hasn't written to disk yet, `since` (the day Money started reading; statement rows before it are skipped), and confirmations waiting for their debit (Mac only). `statements-seen` beside it marks when Downloads was last looked at |
| `~/.config/acadkit/money/unread.jsonl` | ICICI texts, emails and statement rows that matched no template (Mac only) |
| `<pin>/money-unread.json` | when each of those arrived, never the text, leaving out the ones proposed: `send-reminders` pushes one notification each |
| `suggestions`, kind `payment` | a payment the local model proposed (migration 081): the entry and its key, the source and when the message came, never its words. `send-reminders` pushes each once |
| `~/.config/acadkit/models/qwen2.5-1.5b-instruct-q4_k_m.gguf` | the local model, 1.1 GB (Mac only) |

The account export, import and reset cover the Money tables like the rest of my data. Test fixtures
are written by hand: no real names, references or balances. The one real fixture is ICICI's public
TRAI broadcast, as an `attributedBody` blob.

## The numbers

- **Spent this month** is money out from the 1st to today, less refunds. Rent, EMIs, charges and
  one-offs count; transfers don't.
- **Set aside** is each monthly payment not yet paid this month: the announced amount where a
  "to be debited" text gave one, else last month's.
- **Left** is the budget, less spent without one-offs, less set aside.
- **A day** is left ÷ the days remaining, today included.
- **In vs out** is every credit against every spend, this month. Transfers show on their own line.
- **People** is each person's balance since install: paid to them, less received from them.
- **Over pace** is today's spend, without monthly payments, EMIs, charges and one-offs, passing
  what "a day" allowed this morning. The nudge goes out once that day, when a payment crosses it.
  `send-reminders` checks every 10 minutes while a budget is set.
- **Sunday summary**, at 20:00: the week's spend (the 7 days to Sunday, less refunds), against the
  week before, and the biggest category.
- **Subscriptions** are the standing instructions, mandates and payments marked monthly, each with
  its monthly cost and next due date.

## Build order, one PR each

1. Parser for ICICI's texts, emails and statement rows (`packages/core/src/icici.ts`), tested on
   masked copies of every wording above.
2. Tables, row-level security, upload with dedupe, and the mock API for end-to-end tests.
3. Mac reader for Messages: the `chat.db` query, `attributedBody` decoding, the cursor and the
   unknown-text notification. Installed by `npm run mac:install`, with a Full Disk Access check.
4. Mac reader for Mail, live before 7 Jan 2027. This needs the Gmail added to Mail.
5. The Money page, plain: entries by day, cash quick add on the number pad, recategorising,
   merchant rules, the button beside the greeting, the shared lock, and the Money tables in the
   account export and import.
6. Budget, monthly payments set aside, one-offs, upcoming payments and the subscriptions list.
7. Money in: credits, refunds, transfers, settling, and People.
8. Statements: the Downloads watcher, the reconcile, placeholders filled in, and the Sunday reminder.
9. The over-pace nudge and the Sunday summary.
10. Tracker link. This needs the tracker (#131) merged first.
11. Design: three directions on the real page, I pick one, then the polish pass.
12. One real payment, end to end, by text, by email and on the next statement.

## The local model

Qwen2.5 1.5B Instruct (Q4_K_M) through llama.cpp's `llama-completion`, on the Mac
(`scripts/lib/moneyModel.mjs`). It reads one message at a time, at temperature 0, in a fixed JSON
shape, and finds four things: the amount, the name, the date and the reference. A model this small
mislabels the rest (on made-up messages it called an OTP a payment, and a UPI debit not one), so
the message's own words decide them:

| Field | Decided by |
| --- | --- |
| Whether it can be a payment | no OTP, reminder, offer or failure words, and a word for money moving: debited, used, received, credited… |
| Account | "Credit Card" in the message, else savings |
| Direction | that word; the model only breaks a tie ("debited … credited") |
| Kind | UPI, IMPS/NEFT/RTGS, e-mandate, EMI, debit card, refund or interest in the message, else the model's |
| Amount | the model's, kept only if the message writes it after Rs, INR or ₹, and not as a balance or a limit |
| Name | the model's, as the message spells it (spaces the model dropped come back); never one with an account or card number |
| Reference | the model's if the message carries those twelve digits, else the message's one twelve-digit number |
| Date | the model's if the message writes it, else the message's one date, else the day it came; never later than that day, nor more than 45 days before |

A payment received on the credit card proposes nothing: it's the savings debit seen from the other
side, and that debit logs it. On eleven made-up messages in wordings the templates don't read, the
six payments came out right, and the OTP, offer, reminder, decline and card payment proposed
nothing. A message takes 2–3 seconds.

The proposal carries the entry and its key, so Add logs it exactly as the Mac would have, and a
statement that brought it since makes Add only settle it. Dismiss lets it go. Without the model or
llama.cpp, the Mac goes on as before: it says when a message came. `MONEY_MODEL` and `MONEY_LLAMA`
point elsewhere.

## Tests that prove it

- Parser: each wording becomes the right entry, and every notice, OTP, decline and offer becomes
  nothing. Checked once against every ICICI text, email and statement row on the Mac: none unread.
- Dedupe: one payment by text, email and statement gives one entry, and re-reading adds nothing.
- Local model: a reading becomes an entry only with an amount and a name the message carries, and
  the message's words decide the account, direction and kind. An OTP, a reminder, a balance, a
  made-up name or a card payment received proposes nothing. Add logs the proposed entry, Dismiss
  lets it go.
- Decoder: a real `attributedBody` blob gives the right text.
- Statement: rows that match entries add nothing; a charge row adds one charge; reading the same
  PDF twice adds nothing.
- Placeholder: a UPI payment logged by hand and its statement row become one entry that keeps the
  category; a cash entry of the same amount stays apart.
- EMI: a bill payment and the card's "payment received" text become one EMI spend.
- Numbers: a known month with rent, autopays, a one-off and a transfer gives known "left" and "a
  day".
- People: two spellings of one person, merged, give one balance.
- Nudge: a payment that crosses today's pace sends one notification, and a second that day sends
  none.
- End to end: a fixture `chat.db` and an agent run show the entry on `/money`, and recategorising
  it moves its merchant's other entries too.
- Unknown text: a text that matches nothing becomes no entry, lands in the file, and sends one
  notification that carries no message text.
- Privacy: no uploaded row or notification carries message, email or statement text.
