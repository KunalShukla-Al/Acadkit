import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

/**
 * money-texts.sh against a fixture chat.db, as the launch agent runs it, with MONEY_DRY_RUN so
 * nothing leaves the Mac. Mac only: it reads the cursor with plutil.
 */

const SCRIPT = new URL("./money-texts.sh", import.meta.url).pathname;
const BROADCAST = readFileSync(new URL("../lib/fixtures/trai-broadcast.attributedBody.hex", import.meta.url), "utf8").trim();
const RENT = "ICICI Bank Acct XX000 debited for Rs 17250.00 on 01-Dec-26; A LANDLORD credited. UPI:111111111111. Call 1800XXXX for dispute.";
const PAID = "Dear Customer, Acct XX000 is credited with Rs 3200.00 on 28-Nov-26 from A FRIEND. UPI:444444444444-ICICI Bank.";
const DATE = 818_841_600_000_000_000;

describe.skipIf(process.platform !== "darwin")("money-texts.sh", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "acadkit-money-"));
  const db = path.join(dir, "chat.db");
  const state = path.join(dir, "state");
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const sql = (statements: string) => {
    const r = spawnSync("/usr/bin/sqlite3", [db, statements], { encoding: "utf8" });
    expect(r.stderr).toBe("");
  };
  const run = (chatDb = db) => {
    const r = spawnSync("/bin/bash", [SCRIPT], {
      encoding: "utf8",
      env: { ...process.env, MONEY_CHAT_DB: chatDb, MONEY_STATE: state, MONEY_DRY_RUN: "1" },
    });
    return { ...r, cursor: JSON.parse(readFileSync(path.join(state, "cursor.json"), "utf8")) };
  };
  const quote = (s: string) => `'${s.replace(/'/g, "''")}'`;

  sql(`
    create table handle (ROWID integer primary key, id text);
    create table message (ROWID integer primary key, date integer, text text, attributedBody blob, handle_id integer, is_from_me integer default 0);
    insert into handle values (1, 'JD-ICICIT-S'), (2, '+910000000000');
    insert into message (date, text, handle_id) values (${DATE}, ${quote(RENT)}, 1), (${DATE}, 'old news', 2);
  `);

  it("starts after the newest message, reading none of the past", () => {
    const r = run();
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/money: Reading from message 2/);
    expect(r.cursor).toEqual({ texts: 2, waiting: [] });
  });

  it("reads ICICI's new texts only, from the text or the blob, and keeps what it can't read", () => {
    sql(`
      insert into message (date, text, handle_id) values (${DATE}, ${quote(RENT)}, 1), (${DATE}, ${quote(PAID)}, 1);
      insert into message (date, text, handle_id) values (${DATE}, 'Rs 99 from a friend', 2);
      insert into message (date, text, attributedBody, handle_id) values (${DATE}, null, X'${BROADCAST}', 1);
      insert into message (date, text, handle_id) values (${DATE}, 'ICICI Bank: a wording nobody has seen', 1);
      insert into message (date, text, handle_id, is_from_me) values (${DATE}, ${quote(PAID)}, 1, 1);
    `);
    const r = run();
    expect(r.status).toBe(0);
    const out = JSON.parse(r.stdout.split("\n")[0]);
    expect(out.entries.map((e: { party: string; direction: string }) => [e.party, e.direction])).toEqual([
      ["A LANDLORD", "out"],
      ["A FRIEND", "in"],
    ]);
    expect(out.unknown).toBe(1);
    expect(r.cursor.texts).toBe(7);
    const unread = readFileSync(path.join(state, "unread.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    expect(unread).toEqual([{ at: "2026-12-13T08:00:00.000Z", text: "ICICI Bank: a wording nobody has seen", source: "text" }]);
  });

  it("reads nothing twice", () => {
    const r = run();
    expect(JSON.parse(r.stdout.split("\n")[0]).entries).toEqual([]);
    expect(r.cursor.texts).toBe(7);
  });

  it("says Full Disk Access when Messages won't open, and keeps its place", () => {
    const r = run(path.join(dir, "missing", "chat.db"));
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/turn on Full Disk Access/);
    expect(r.cursor.texts).toBe(7);
  });
});
