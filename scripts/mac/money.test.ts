import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { emlx } from "../lib/fixtures/emlx.ts";
import { statementPdf } from "../lib/fixtures/statement.ts";

/**
 * money.sh against a fixture Messages database, Mail store and Downloads folder, as the launch
 * agent runs it, with MONEY_DRY_RUN so nothing leaves the Mac. Mac only: it reads the cursor with
 * plutil.
 */

const SCRIPT = new URL("./money.sh", import.meta.url).pathname;
const BROADCAST = readFileSync(new URL("../lib/fixtures/trai-broadcast.attributedBody.hex", import.meta.url), "utf8").trim();
const RENT = "ICICI Bank Acct XX000 debited for Rs 17250.00 on 01-Dec-26; A LANDLORD credited. UPI:111111111111. Call 1800XXXX for dispute.";
const PAID = "Dear Customer, Acct XX000 is credited with Rs 3200.00 on 28-Nov-26 from A FRIEND. UPI:444444444444-ICICI Bank.";
const DATE = 818_841_600_000_000_000;
const UPI = emlx({
  subject: "Alert for transaction through ICICI Bank iMobile",
  plain:
    "Dear Customer, You have successfully made a UPI payment of ₹ 630.0 using the iMobile app to A SHOP . The payment was initiated from your ICICI bank account XXXXXXXX0000 through transaction ID 999999999999 on Dec 13, 2026 at 02:05 PM .",
});
const DEPOSIT = emlx({ subject: "Cash deposit", id: "<3@icicibank.com>", plain: "Dear Customer, A cash deposit of Rs. 5,000.00 has been done in your Account XX000 on 13-Dec-26." });
const ODD = emlx({ subject: "Transaction alert", id: "<2@icicibank.com>", plain: "A wording nobody has seen." });

describe.skipIf(process.platform !== "darwin")("money.sh", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "acadkit-money-"));
  const chat = path.join(dir, "chat.db");
  const mail = path.join(dir, "V10");
  const index = path.join(mail, "MailData", "Envelope Index");
  const inbox = path.join(mail, "ACCOUNT", "INBOX.mbox", "STORE", "Data", "1", "Messages");
  const allMail = path.join(mail, "ACCOUNT", "[Gmail].mbox", "All Mail.mbox", "STORE", "Data", "1", "Messages");
  const state = path.join(dir, "state");
  const downloads = path.join(dir, "Downloads");
  mkdirSync(downloads);
  mkdirSync(path.dirname(index), { recursive: true });
  mkdirSync(inbox, { recursive: true });
  mkdirSync(allMail, { recursive: true });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const sql = (db: string, statements: string) => {
    expect(spawnSync("/usr/bin/sqlite3", [db, statements], { encoding: "utf8" }).stderr).toBe("");
  };
  const run = (chatDb = chat) => {
    const r = spawnSync("/bin/bash", [SCRIPT], {
      encoding: "utf8",
      env: { ...process.env, MONEY_CHAT_DB: chatDb, MONEY_MAIL_DIR: mail, MONEY_DOWNLOADS: downloads, MONEY_STATE: state, MONEY_DRY_RUN: "1" },
    });
    const plans = r.stdout.split("\n").filter((l) => l.startsWith("{")).map((l) => JSON.parse(l));
    const parties = (source: string) => plans.find((p) => p.source === source)?.entries.map((e: { party: string }) => e.party);
    return { ...r, parties, cursor: JSON.parse(readFileSync(path.join(state, "cursor.json"), "utf8")) };
  };
  const quote = (s: string) => `'${s.replace(/'/g, "''")}'`;
  const unread = () => readFileSync(path.join(state, "unread.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));

  sql(chat, `
    create table handle (ROWID integer primary key, id text);
    create table message (ROWID integer primary key, date integer, text text, attributedBody blob, handle_id integer, is_from_me integer default 0);
    insert into handle values (1, 'JD-ICICIT-S'), (2, '+910000000000');
    insert into message (date, text, handle_id) values (${DATE}, ${quote(RENT)}, 1), (${DATE}, 'old news', 2);
  `);
  sql(index, `
    create table addresses (ROWID integer primary key, address text);
    create table subjects (ROWID integer primary key, subject text);
    create table messages (ROWID integer primary key, sender integer, subject integer, date_received integer);
    insert into addresses values (1, 'alerts@icicibank.com'), (2, 'customercare@icici.bank.in'), (3, 'alerts@icicibank.com.example.net'), (4, 'a@friend.example');
    insert into subjects values (1, 'An ICICI email');
    insert into messages values (1000, 1, 1, 0);
  `);

  /** A statement row's date, `days` from today in India. */
  const printed = (days: number) => {
    const [y, m, d] = new Date(Date.now() + days * 86_400_000).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }).split("-");
    return `${d}.${m}.${y}`;
  };
  const statement = (name: string) => {
    writeFileSync(
      path.join(downloads, name),
      statementPdf([
        [
          { date: printed(-30), remarks: ["Debit trxn MABchgs-Aug26+GST"], withdrawal: "206.71", balance: "100.00" },
          { date: printed(0), remarks: ["Debit trxn POSDEC CHG/18-06-2026/0000+GST"], withdrawal: "29.50", balance: "70.50" },
        ],
      ])
    );
    // The run before marked an earlier moment, however fast the test runs.
    const marker = path.join(state, "statements-seen");
    const before = new Date(Date.now() - 5_000);
    if (existsSync(marker)) utimesSync(marker, before, before);
  };

  it("starts after the newest text and email, reading none of the past, and no statement already in Downloads", () => {
    statement("OpTransactionHistory01-12-2026.pdf");
    const r = run();
    expect(r.status).toBe(0);
    expect(r.cursor).toEqual({ texts: 2, mail: 1000, mailPending: [], waiting: [], since: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
    expect(r.parties("statement")).toEqual([]);
  });

  it("reads ICICI's new texts and emails, and keeps what it can't read", () => {
    sql(chat, `
      insert into message (date, text, handle_id) values (${DATE}, ${quote(RENT)}, 1), (${DATE}, ${quote(PAID)}, 1);
      insert into message (date, text, handle_id) values (${DATE}, 'Rs 99 from a friend', 2);
      insert into message (date, text, attributedBody, handle_id) values (${DATE}, null, X'${BROADCAST}', 1);
      insert into message (date, text, handle_id) values (${DATE}, 'ICICI Bank: a wording nobody has seen', 1);
      insert into message (date, text, handle_id, is_from_me) values (${DATE}, ${quote(PAID)}, 1, 1);
    `);
    sql(index, `insert into messages values (1001, 1, 1, 0), (1002, 1, 1, 0), (1003, 3, 1, 0), (1004, 2, 1, 0), (1005, 4, 1, 0), (1006, 1, 1, 0);`);
    writeFileSync(path.join(inbox, "1001.emlx"), UPI);
    writeFileSync(path.join(allMail, "1002.emlx"), UPI);
    writeFileSync(path.join(inbox, "1003.emlx"), DEPOSIT);
    writeFileSync(path.join(inbox, "1004.partial.emlx"), ODD);
    writeFileSync(path.join(inbox, "1005.emlx"), DEPOSIT);

    const r = run();
    expect(r.status).toBe(0);
    expect(r.parties("text")).toEqual(["A LANDLORD", "A FRIEND"]);
    // 1002 is Gmail's All Mail copy of 1001; 1003 only looks like ICICI; 1005 is someone else's
    expect(r.parties("email")).toEqual(["A SHOP"]);
    expect(unread().map((u) => [u.source, u.text])).toEqual([
      ["text", "ICICI Bank: a wording nobody has seen"],
      ["email", "Transaction alert | A wording nobody has seen."],
    ]);
    expect(r.cursor).toMatchObject({ texts: 7, mail: 1006, mailPending: [{ id: 1006 }] });
    expect(readFileSync(path.join(state, "mail-pending"), "utf8")).toBe("1006");
  });

  it("reads an email once Mail writes its file, and nothing twice", () => {
    writeFileSync(path.join(inbox, "1006.emlx"), DEPOSIT);
    const r = run();
    expect(r.parties("text")).toEqual([]);
    expect(r.parties("email")).toEqual(["Cash deposit"]);
    expect(r.cursor).toMatchObject({ texts: 7, mail: 1006, mailPending: [] });
    expect(run().parties("email")).toEqual([]);
  });

  it("reads a statement saved to Downloads once, adding only rows from the day Money started", () => {
    rmSync(path.join(downloads, "OpTransactionHistory01-12-2026.pdf"));
    statement("OpTransactionHistory13-12-2026.pdf");
    writeFileSync(path.join(downloads, "notes.pdf"), "not a statement");
    const r = run();
    expect(r.status).toBe(0);
    expect(r.parties("statement")).toEqual(["Declined payment fee"]);
    expect(existsSync(path.join(downloads, "OpTransactionHistory13-12-2026.pdf"))).toBe(true);
    expect(run().parties("statement")).toEqual([]);
  });

  it("leaves no copy of a message or statement in the state folder", () => {
    expect(existsSync(path.join(state, "texts.json"))).toBe(false);
    expect(existsSync(path.join(state, "mail-in"))).toBe(false);
    expect(existsSync(path.join(state, "statements-in"))).toBe(false);
  });

  it("says Full Disk Access when Messages won't open, and still reads Mail", () => {
    sql(index, `insert into messages values (1007, 1, 1, 0);`);
    writeFileSync(path.join(inbox, "1007.emlx"), emlx({ subject: "Cash deposit", id: "<4@icicibank.com>", plain: "Dear Customer, A cash deposit of Rs. 700.00 has been done in your Account XX000 on 14-Dec-26." }));
    const r = run(path.join(dir, "missing", "chat.db"));
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/Messages is closed to \/bin\/bash: turn on Full Disk Access/);
    expect(r.parties("email")).toEqual(["Cash deposit"]);
    expect(r.cursor).toMatchObject({ texts: 7, mail: 1007 });
  });
});
