/**
 * ICICI Bank's texts, alert emails and statement rows, read into what
 * happened: a payment in or out, a payment coming up, a subscription starting
 * or ending, or a notice that carries nothing.
 *
 * Every wording here comes from real messages. One the parser doesn't know
 * gives null, so the Mac can keep it and say so instead of guessing. Balances
 * in the texts are never read.
 */

export type Account = "savings" | "credit";
export type Direction = "out" | "in";
export type Kind =
  | "upi"
  | "card"
  | "autopay"
  | "standing"
  | "bill"
  | "emi"
  | "transfer"
  | "cash"
  | "deposit"
  | "interest"
  | "charge"
  | "refund";

export interface Entry {
  account: Account;
  direction: Direction;
  kind: Kind;
  /** The day the bank gives, YYYY-MM-DD. */
  date: string;
  paise: number;
  /** Who was paid, or who paid, as ICICI writes it. */
  party: string;
  /** The payment's own reference, when the wording carries one: `rrn:…` (UPI, IMPS, autopay), `neft:…`, `rtgs:…`. */
  ref: string | null;
  /** A reversal names the payment it undoes. */
  reverses?: string;
}

export type Frequency = "monthly" | "yearly" | "as presented" | "other";

export type Event =
  | { type: "entry"; entry: Entry }
  /** Names a debit that arrives in its own text: a bill's biller, a card bill paid as an EMI, a standing instruction's merchant. */
  | { type: "confirm"; kind: "bill" | "emi" | "standing"; date: string; paise: number; party: string }
  | { type: "upcoming"; due: string; paise: number; party: string }
  /** `max` is in the currency's smallest unit; null when the mandate has no ceiling. */
  | { type: "subscription"; party: string; currency: string; max: number | null; frequency: Frequency; starts: string | null; ends: string | null; ref: string }
  | { type: "subscriptionEnd"; party: string; ref: string }
  | { type: "notice" };

// ---------- amounts, dates, names ----------

/** "1,50,000.00" or "2154.5" in whole paise, without floating point. */
export function toPaise(amount: string): number {
  const [rupees, frac = ""] = amount.replace(/,/g, "").split(".");
  return Number(rupees || "0") * 100 + Number((frac + "00").slice(0, 2));
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function iso(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

const year = (y: string) => (y.length === 2 ? 2000 + Number(y) : Number(y));
const month = (name: string) => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;

/** Every date ICICI writes ("30-Nov-26", "02/12/2026", "Nov 20, 2026", "2 September 2025", "25.06.2026", "2026-08-25"), as YYYY-MM-DD. Day before month when both are numbers. */
export function toISO(date: string): string | null {
  const t = date.replace(/,/g, " ").replace(/\s+/g, " ").trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (m) return iso(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})[-/ ]([A-Za-z]{3,9})[-/ ](\d{2}|\d{4})$/.exec(t);
  if (m) return iso(year(m[3]), month(m[2]), Number(m[1]));
  m = /^([A-Za-z]{3,9}) (\d{1,2}) (\d{4})$/.exec(t);
  if (m) return iso(Number(m[3]), month(m[1]), Number(m[2]));
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/.exec(t);
  if (m) return iso(year(m[3]), Number(m[2]), Number(m[1]));
  return null;
}

/** A name with ICICI's noise taken off: the card prefix, a title, punctuation and case. */
export function partyKey(party: string): string {
  return party
    .toUpperCase()
    .replace(/^V(IN|SI)\*/, "")
    .replace(/[^A-Z0-9]+/g, " ")
    .trim()
    .replace(/^(MR|MRS|MS|DR|M S) /, "");
}

/**
 * Whether two names are one party. ICICI cuts names to a different length in
 * each place (10 letters on a statement, 15 in a text), so one being the start
 * of the other is a match.
 */
export function sameParty(a: string, b: string): boolean {
  const x = partyKey(a);
  const y = partyKey(b);
  if (Math.min(x.length, y.length) < 4) return x === y;
  return x.startsWith(y) || y.startsWith(x);
}

/**
 * What makes one payment the same in a text and an email: its reference, or
 * else its account, direction, day, amount and party. Texts and emails cut a
 * merchant at different lengths (`APPLESERV`, `APPLESERVIC`), so only the
 * party's first 8 letters count.
 */
export function entryKey(e: Entry): string {
  return e.ref ?? [e.account, e.direction, e.date, e.paise, partyKey(e.party).slice(0, 8)].join("|");
}

// ---------- building events ----------

type Fields = Omit<Entry, "date" | "paise"> & { date: string; amount: string };

function entry(f: Fields): Event | null {
  const date = toISO(f.date);
  if (!date) return null;
  const { amount, ...rest } = f;
  return { type: "entry", entry: { ...rest, party: rest.party.trim(), date, paise: toPaise(amount) } };
}

function confirm(kind: "bill" | "emi" | "standing", date: string, amount: string, party: string): Event | null {
  const d = toISO(date);
  return d ? { type: "confirm", kind, date: d, paise: toPaise(amount), party: party.trim() } : null;
}

function upcoming(due: string, amount: string, party: string): Event | null {
  const d = toISO(due);
  return d ? { type: "upcoming", due: d, paise: toPaise(amount), party: party.trim() } : null;
}

function frequency(f: string): Frequency {
  const t = f.replace(/\s+/g, "").toLowerCase();
  if (t === "monthly") return "monthly";
  if (t === "annual" || t === "yearly") return "yearly";
  if (t === "aspresented") return "as presented";
  return "other";
}

function subscription(party: string, currency: string, max: string, freq: string, starts: string, ends: string, ref: string): Event {
  return {
    type: "subscription",
    party: party.trim(),
    currency: currency.toUpperCase(),
    max: max ? toPaise(max) : null,
    frequency: frequency(freq),
    starts: toISO(starts),
    ends: toISO(ends),
    ref,
  };
}

/** A UPI mandate is known by its merchant: its creation and its revocation carry different RRNs. */
const mandateRef = (party: string) => `mandate:${partyKey(party)}`;

/** The text after "Info" on a savings account debit. */
function debitInfo(info: string, date: string, amount: string): Event | null {
  const out = { account: "savings", direction: "out", date, amount, ref: null } as const;
  if (/^BIL\*BPAY\*/.test(info)) return entry({ ...out, kind: "bill", party: "Bill pay" });
  if (/^BIL\*ONL\*/.test(info)) return entry({ ...out, kind: "bill", party: "Online bill" });
  // Net banking to another account. A credit card's "payment received" text names it an EMI.
  if (/^BIL\*INFT\*/.test(info)) return entry({ ...out, kind: "transfer", party: "Net banking transfer" });
  if (/^BIL\*Consumer/.test(info)) return entry({ ...out, kind: "emi", party: "Loan EMI" });
  if (/^CASH PAID/.test(info)) return entry({ ...out, kind: "cash", party: "Cash at a branch" });
  if (/^TDS on Cash/.test(info)) return entry({ ...out, kind: "charge", party: "Tax on cash withdrawal" });
  return null;
}

/** The text after "Info" on a savings account credit. */
function creditInfo(info: string, date: string, amount: string): Event | null {
  const inn = { account: "savings", direction: "in", date, amount, ref: null } as const;
  let m = /^NEFT-([A-Z0-9]+)-?(.*)$/.exec(info);
  if (m) return entry({ ...inn, kind: "transfer", party: m[2].trim() || "NEFT", ref: `neft:${m[1]}` });
  m = /^RTGS-([A-Z0-9]+)-?(.*)$/.exec(info);
  if (m) return entry({ ...inn, kind: "transfer", party: m[2].trim() || "RTGS", ref: `rtgs:${m[1]}` });
  if (/^(CAM\*|BY CASH)/.test(info)) return entry({ ...inn, kind: "deposit", party: "Cash deposit" });
  m = /^(?:CMS\/)?VISA REF (.+)$/.exec(info);
  if (m) return entry({ ...inn, kind: "refund", party: m[1].trim() });
  if (/Int\.Pd/.test(info)) return entry({ ...inn, kind: "interest", party: "Interest" });
  return null;
}

/** A card payment's merchant code: `VSI*` is a standing instruction, anything else a purchase. */
const cardKind = (code: string): Kind => (/^VSI\*/.test(code) ? "standing" : "card");

// ---------- texts ----------

const AMT = String.raw`([\d,]+(?:\.\d+)?)`;
const DATE = String.raw`(\d{1,2}-[A-Za-z]{3}-\d{2,4}|\d{1,2}\/\d{1,2}\/\d{4})`;
const R = (pattern: string) => new RegExp(pattern);

type Template = [RegExp, (m: RegExpExecArray) => Event | null];

const TEXTS: Template[] = [
  // ---- spends ----
  [
    R(String.raw`^ICICI Bank Acct XX\d+ debited for Rs ${AMT} on ${DATE}; (.+?) credited\. UPI:(\d+)`),
    (m) => entry({ account: "savings", direction: "out", kind: "upi", amount: m[1], date: m[2], party: m[3], ref: `rrn:${m[4]}` }),
  ],
  [
    R(String.raw`^ICICI Bank Acct XX\d+ debited with Rs ${AMT} on ${DATE} & (Acct XX\d+) credited\.IMPS:(\d+)`),
    (m) => entry({ account: "savings", direction: "out", kind: "transfer", amount: m[1], date: m[2], party: m[3], ref: `rrn:${m[4]}` }),
  ],
  [
    R(String.raw`^Rs\. ${AMT} debited from ICICI Bank Acc XX\d+ on ${DATE} (.+?) ?\. ?Bal Rs`),
    (m) => entry({ account: "savings", direction: "out", kind: cardKind(m[3]), amount: m[1], date: m[2], party: m[3], ref: null }),
  ],
  [R(String.raw`^ICICI Bank Acc XX\d+ debited Rs\. ${AMT} on ${DATE} Info(.+?) ?\.Avl Bal`), (m) => debitInfo(m[3], m[2], m[1])],
  [
    R(String.raw`^Rs ${AMT} successfully debited from ICICI Bank XX\d+ on ${DATE} towards (.+?) via UPI AutoPay mandate ?\. RRN: ?(\d+)`),
    (m) => entry({ account: "savings", direction: "out", kind: "autopay", amount: m[1], date: m[2], party: m[3], ref: `rrn:${m[4]}` }),
  ],
  [
    R(String.raw`^Rs ${AMT} debited from ICICI Bank Savings Account XX\d+ on ${DATE} towards (.+?) for (?:[\w ]+ )?AutoPay Retrieval Ref No\.? ?(\d+)`),
    (m) => entry({ account: "savings", direction: "out", kind: "autopay", amount: m[1], date: m[2], party: m[3], ref: `rrn:${m[4]}` }),
  ],
  [
    R(String.raw`^Your account has been successfully debited with Rs ${AMT} on ${DATE} towards (.+?) for (?:[\w ]+ )?AutoPay, RRN (\d+)`),
    (m) => entry({ account: "savings", direction: "out", kind: "autopay", amount: m[1], date: m[2], party: m[3], ref: `rrn:${m[4]}` }),
  ],
  [
    R(String.raw`^We have successfully processed payment of INR ${AMT} to Merchant (.+?), as per Standing Instruction \w+ on ${DATE}`),
    (m) => confirm("standing", m[3], m[1], m[2]),
  ],
  [
    R(String.raw`^Dear Customer, we have successfully processed the payment of INR ${AMT} for (.+?), as per the Standing Instruction \w+, on ${DATE}`),
    (m) => confirm("standing", m[3], m[1], m[2]),
  ],
  [R(String.raw`^(.+?) bill of Rs ${AMT} for .+? paid on (\d{2}-\d{2}-\d{4})`), (m) => confirm("bill", m[3], m[2], m[1])],
  [
    R(String.raw`^Dear Customer, Payment of INR ${AMT} has been received on your ICICI Bank Credit Card Account \S+ on ${DATE}`),
    (m) => confirm("emi", m[2], m[1], "Credit card bill"),
  ],

  // ---- money in ----
  [
    R(String.raw`^Dear Customer, Acct XX\d+ is credited with Rs ${AMT} on ${DATE} from (.+?)\. UPI:(\d+)`),
    (m) => entry({ account: "savings", direction: "in", kind: "upi", amount: m[1], date: m[2], party: m[3], ref: `rrn:${m[4]}` }),
  ],
  [R(String.raw`^(?:Your )?ICICI Bank Account XX\d+ credited:Rs\. ${AMT} on ${DATE}\. Info (.+?)\. Available Balance`), (m) => creditInfo(m[3], m[2], m[1])],
  [
    R(String.raw`^Dear Customer, your ICICI Bank Account X+\d+ has been credited with Rs ${AMT} on ${DATE} as reversal of transaction with UPI: ?(\d+)`),
    (m) => entry({ account: "savings", direction: "in", kind: "refund", amount: m[1], date: m[2], party: "UPI reversal", ref: `reversal:${m[3]}`, reverses: `rrn:${m[3]}` }),
  ],

  // ---- credit card ----
  [
    R(String.raw`^ICICI Bank Credit Card XX\d+ debited for INR ${AMT} on ${DATE} for UPI-(\d+)-(.+?)\. To dispute`),
    (m) => entry({ account: "credit", direction: "out", kind: "upi", amount: m[1], date: m[2], party: m[4], ref: `rrn:${m[3]}` }),
  ],
  [
    R(String.raw`^(?:Rs|INR) ${AMT} spent (?:on|using) ICICI Bank Card XX\d+ on ${DATE} (?:at|on) (.+?)\. Avl (?:Lmt|Limit)`),
    (m) => entry({ account: "credit", direction: "out", kind: "card", amount: m[1], date: m[2], party: m[3], ref: null }),
  ],
  [
    R(String.raw`^Reversal of Rs ${AMT} credited to ICICI Bank Credit Card XX\d+ on ${DATE}`),
    (m) => entry({ account: "credit", direction: "in", kind: "refund", amount: m[1], date: m[2], party: "Card reversal", ref: null }),
  ],
  [
    R(String.raw`^(.+?) refund of Rs ${AMT} credited to your ICICI Bank Credit Card XX\d+ on ${DATE}`),
    (m) => entry({ account: "credit", direction: "in", kind: "refund", amount: m[2], date: m[3], party: /^UPI-\d+-(.+)$/.exec(m[1])?.[1] ?? "Online refund", ref: null }),
  ],

  // ---- coming up ----
  [R(String.raw`^(.+?) bill of Rs ${AMT} for .+? is due on (\d{2}-\d{2}-\d{4}|\d{4}-\d{2}-\d{2})`), (m) => upcoming(m[3], m[2], m[1])],
  [
    R(String.raw`^ICICI Bank SAVINGS Account XX\d+ will be debited for Rs ${AMT} on ${DATE} towards Autopay for (.+?), [\w ]*Mandate,`),
    (m) => upcoming(m[2], m[1], m[3]),
  ],
  [R(String.raw`^Your account will be debited with Rs ${AMT} on ${DATE} towards (.+?) for AutoPay`), (m) => upcoming(m[2], m[1], m[3])],
  [
    R(String.raw`^Payment of INR ${AMT} towards Merchant (.+?) to be debited from ICICI Bank Debit Card \d+, as per Standing Instruction \w+, is due by ${DATE}`),
    (m) => upcoming(m[3], m[1], m[2]),
  ],
  [
    R(String.raw`^Dear Customer, your payment of (?:Rs|INR) ${AMT} for (.+?) to be debited from your ICICI Bank Debit Card (?:XX)?\d+, as per Standing Instructions? \w+, is due by ${DATE}`),
    (m) => upcoming(m[3], m[1], m[2]),
  ],
  [R(String.raw`^EMI of Rs ${AMT} for ICICI Bank Consumer Finance Loan XX\d+ is due on ${DATE}`), (m) => upcoming(m[2], m[1], "Loan EMI")],

  // ---- subscriptions ----
  [
    R(String.raw`activated Standing Instructions? on (?:your )?ICICI Bank Debit Card \d+\. Merchant: (.+?), Maximum Amount: ([A-Z]+) ${AMT}, Frequency: ([\w ]+?), Start Date: ([\d/]+), End Date: ([\w /]+?), Mandate ID: (\w+)`),
    (m) => subscription(m[1], m[2], m[3], m[4], m[5], m[6], `si:${m[7]}`),
  ],
  [
    R(String.raw`^Your AutoPay mandate with (\w+) is successfully created towards (.+?) from ${DATE} to ${DATE} for Rs ${AMT}`),
    (m) => subscription(m[2], "INR", m[5], m[1], m[3], m[4], mandateRef(m[2])),
  ],
  [
    R(String.raw`^As per your request, Standing Instruction (\w+) on ICICI Bank Debit Card \d+ has been cancelled\. Merchant: (.+?), Maximum Amount`),
    (m) => ({ type: "subscriptionEnd", party: m[2].trim(), ref: `si:${m[1]}` }),
  ],
  [
    R(String.raw`^Post your authentication, Standing Instruction (\w+) for Merchant (.+?) on ICICI Bank Debit Card \d+ has been paused`),
    (m) => ({ type: "subscriptionEnd", party: m[2].trim(), ref: `si:${m[1]}` }),
  ],
  [
    R(String.raw`^Dear Customer, your AutoPay mandate is successfully revoked towards (.+?) for Rs`),
    (m) => ({ type: "subscriptionEnd", party: m[1].trim(), ref: mandateRef(m[1]) }),
  ],
];

/** ICICI texts that carry nothing to log: OTPs, requests, declines, account and card service messages. */
const TEXT_NOTICES = new RegExp(
  [
    String.raw`One[- ]Time Password`,
    String.raw`\bOTP\b`,
    String.raw`requested money`,
    String.raw`Monthly Average Balance`,
    String.raw`Statement is sent`,
    String.raw`was declined`,
    String.raw`unable to confirm txn`,
    String.raw`could not be processed`,
    String.raw`^Payee .+ added`,
    String.raw`mins have passed since adding`,
    String.raw`Google Pay registration`,
    String.raw`iMobile`,
    String.raw`UPI PIN`,
    String.raw`biometric authentication`,
    String.raw`cooling period`,
    String.raw`update KYC`,
    String.raw`Important update regarding`,
    String.raw`^Out for Delivery`,
    String.raw`^Delivered!`,
    String.raw`converted into EMI`,
    String.raw`^Dear Customer, EMI transaction of`,
    String.raw`Cardless EMI`,
    String.raw`Loan Account XX\d+ has been linked`,
    String.raw`consent for loan booking`,
    String.raw`payment Rs [\d,.]+ overdue`,
    String.raw`^Calls from ICICI Bank`,
    String.raw`^Incorrect password`,
    String.raw`SMS alerts for`,
  ].join("|"),
);

const clean = (s: string) => s.replace(/\s+/g, " ").trim();

function first(templates: Template[], text: string): Event | null | undefined {
  for (const [re, build] of templates) {
    const m = re.exec(text);
    if (m) return build(m);
  }
  return undefined;
}

/** An ICICI text message. Null when its wording is new. */
export function parseText(text: string): Event | null {
  const t = clean(text);
  const found = first(TEXTS, t);
  if (found !== undefined) return found;
  return TEXT_NOTICES.test(t) ? { type: "notice" } : null;
}

// ---------- emails ----------

const EDATE = String.raw`(\d{1,2}-[A-Za-z]{3}-\d{2,4}|\d{1,2}\/\d{1,2}\/\d{4}|\d{1,2}-\d{1,2}-\d{4}|[A-Za-z]{3} \d{1,2}, ?\d{4}|\d{1,2} [A-Za-z]+ \d{4})`;

const EMAILS: Template[] = [
  [
    R(String.raw`A purchase of Rs\. ${AMT} has been made using your Debit Card linked to ICICI Bank Account XX\d+ on ${EDATE}\. Info: (.+?) ?\. The Available Balance`),
    (m) => entry({ account: "savings", direction: "out", kind: cardKind(m[3]), amount: m[1], date: m[2], party: m[3], ref: null }),
  ],
  [
    R(String.raw`Your ICICI Bank Credit Card XX\d+ has been used for a transaction of INR ${AMT} on ${EDATE} at [\d:]+\. Info: (.+?)\. The Available Credit Limit`),
    (m) => {
      const upi = /^UPI-(\d+)-(.+)$/.exec(m[3]);
      return upi
        ? entry({ account: "credit", direction: "out", kind: "upi", amount: m[1], date: m[2], party: upi[2], ref: `rrn:${upi[1]}` })
        : entry({ account: "credit", direction: "out", kind: "card", amount: m[1], date: m[2], party: m[3], ref: null });
    },
  ],
  [
    R(String.raw`You have successfully made a UPI payment of ₹ ?${AMT} using the iMobile app to (.+?) ?\. The payment was initiated from your ICICI bank account X+\d+ through transaction ID (\d+) on ${EDATE}`),
    (m) => entry({ account: "savings", direction: "out", kind: "upi", amount: m[1], date: m[4], party: m[2], ref: `rrn:${m[3]}` }),
  ],
  [
    R(String.raw`You have made an online (IMPS|NEFT) payment of Rs ${AMT} towards (.+?) on ${EDATE} at .+? from your ICICI Bank Savings Account X+\d+\. The Transaction ID is (\w+)\.`),
    (m) => entry({ account: "savings", direction: "out", kind: "transfer", amount: m[2], date: m[4], party: m[3], ref: `${m[1] === "IMPS" ? "rrn" : "neft"}:${m[5]}` }),
  ],
  [
    R(String.raw`We have successfully processed your payment of (?:INR|Rs) ${AMT} towards (.+?), with Standing Instruction \w+, on ${EDATE}, through your ICICI Bank Debit Card`),
    (m) => confirm("standing", m[3], m[1], m[2]),
  ],
  [
    R(String.raw`We have received payment of INR ${AMT} on your ICICI Bank Credit Card account .+? on ${EDATE}\.`),
    (m) => confirm("emi", m[2], m[1], "Credit card bill"),
  ],
  [
    R(String.raw`A cash deposit of Rs\.? ${AMT} has been done in your Account XX\d+ on ${EDATE}\.`),
    (m) => entry({ account: "savings", direction: "in", kind: "deposit", amount: m[1], date: m[2], party: "Cash deposit", ref: null }),
  ],
  [R(String.raw`Your ICICI Bank Account XX\d+ has been credited with INR ${AMT} on ${EDATE}\. Info: (.+?)\. `), (m) => creditInfo(m[3], m[2], m[1])],
  [
    R(String.raw`Your payment of (?:INR|Rs) ${AMT} towards (.+?) through Standing Instruction \w+ is due on ${EDATE} and will be debited`),
    (m) => upcoming(m[3], m[1], m[2]),
  ],
  [
    R(String.raw`We have successfully registered the Standing Instruction on your ICICI Bank Debit Card \d+ as per the following details: Merchant Name: (.+?) Maximum Amount: ([A-Z]+)\.? ${AMT} Frequency: (.+?) Start Date: ([\d/]+) End Date: (.+?) Mandate ID: (\w+)`),
    (m) => subscription(m[1], m[2], m[3], m[4], m[5], m[6], `si:${m[7]}`),
  ],
  [
    R(String.raw`The Standing Instruction on your ICICI Bank Debit Card \d+ has been successfully cancelled\. Merchant Name: (.+?) Maximum Amount: .*?Mandate ID: (\w+)`),
    (m) => ({ type: "subscriptionEnd", party: m[1].trim(), ref: `si:${m[2]}` }),
  ],
];

/** Subjects of emails that report money moving. Any other ICICI email is news, offers or security advice. */
const MONEY_SUBJECT = /transaction|payment|standing instruction|purchase|debit|credit|deposit/i;
const NOT_MONEY_SUBJECT = /OTP|statement|invoice|payee|registration|login|log into|KYC|scam|fraud|offer|discontinu|EMI on Card/i;

/** An ICICI email, by its subject and its body as plain text. Null when it reports money in a wording that's new. */
export function parseEmail(subject: string, body: string): Event | null {
  const found = first(EMAILS, clean(body));
  if (found !== undefined) return found;
  return MONEY_SUBJECT.test(subject) && !NOT_MONEY_SUBJECT.test(subject) ? null : { type: "notice" };
}

// ---------- statement rows ----------

export interface StatementRow {
  /** As printed: "25.06.2026". */
  date: string;
  remarks: string;
  /** As printed; empty when the row went the other way. */
  withdrawal: string;
  deposit: string;
}

/** One row of an iMobile account statement. Null when its remarks are new. */
export function parseStatementRow(row: StatementRow): Entry | null {
  const out = Boolean(row.withdrawal.trim());
  const amount = out ? row.withdrawal : row.deposit;
  const date = toISO(row.date);
  if (!date || !amount.trim()) return null;
  const r = clean(row.remarks);
  const make = (kind: Kind, party: string, ref: string | null = null): Entry => ({
    account: "savings",
    direction: out ? "out" : "in",
    kind,
    date,
    paise: toPaise(amount),
    party: party.trim(),
    ref,
  });

  let m = /UPI\/([^/]*)\/[^/]*\/([^/]*)\/[^/]*\/(\d{12})\//.exec(r);
  if (m) {
    const kind = out ? (/Mandate|Execution/i.test(m[2]) ? "autopay" : "upi") : /Refund|Mandate/i.test(m[2]) ? "refund" : "upi";
    return make(kind, m[1], `rrn:${m[3]}`);
  }
  m = /VISA trxn (VIN|VSI)\/(PAYMNT RVSL\/)?([^/]+)\//.exec(r);
  if (m) return make(m[2] ? "refund" : m[1] === "VSI" ? "standing" : "card", `${m[1]}*${m[3].trim()}`);
  m = /BIL\/BPAY\/[^/]*\/BBPS\/([^/]+)/.exec(r);
  if (m) return make("bill", m[1]);
  if (/BIL\/INFT\/[^/]*\/CC BillPay/.test(r)) return make("emi", "Credit card bill");
  if (/BIL\/INFT\//.test(r)) return make("transfer", "Net banking transfer");
  if (/BIL\/Consumer Loans/.test(r)) return make("emi", "Loan EMI");
  if (/BIL\/ONL\//.test(r)) return make("bill", "Online bill");
  m = /\b(NEFT|RTGS)-([A-Z0-9]+)-([^-]*)/.exec(r);
  if (m) return make("transfer", m[3] || m[1], `${m[1].toLowerCase()}:${m[2]}`);
  m = /MMT\/IMPS\/(\d{12})\/([^/]*)/.exec(r);
  if (m) return make("transfer", m[2] || "IMPS", `rrn:${m[1]}`);
  if (/Int\.Pd/.test(r)) return make("interest", "Interest");
  if (/BY CASH|CAM\/\w+\/CASH DEP/.test(r)) return make("deposit", "Cash deposit");
  if (/CASH PAID/.test(r)) return make("cash", "Cash at a branch");
  m = /(?:CMS\/)?VISA REF (.+?)(?: www\.|$)/.exec(r);
  if (m) return make("refund", m[1]);
  if (/POSDEC CHG/.test(r)) return make("charge", "Declined payment fee");
  if (/MABchgs/.test(r)) return make("charge", "Low balance fee");
  if (/CashDep Chgs/.test(r)) return make("charge", "Cash deposit fee");
  if (/TDS/.test(r)) return make("charge", "Tax on cash withdrawal");
  return null;
}
