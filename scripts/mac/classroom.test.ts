import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { emlx } from "../lib/fixtures/emlx.ts";

/**
 * classroom.sh against a fixture Mail store, as the launch agent runs it, with CLASSROOM_DRY_RUN
 * so nothing leaves the Mac. Mac only: it reads the cursor with plutil.
 */

const SCRIPT = new URL("./classroom.sh", import.meta.url).pathname;
const FROM = "teacher@classroom.google.com";
const ASSIGNMENT = emlx({
  subject: 'New assignment: "Lab 3 record"',
  id: "<a1@classroom.google.com>",
  from: FROM,
  date: "Tue, 12 Jan 2027 09:30:00 +0530",
  plain: "Notification settings DAA 21CSC204J: Sem-4 / A\n\nNEW ASSIGNMENT\n\nDue Jan 15, 11:59 PM\n\nLab 3 record\n\nOpen",
});
const ANNOUNCEMENT = emlx({
  subject: 'New announcement: "CT-1 on Monday"',
  id: "<a2@classroom.google.com>",
  from: FROM,
  plain: "Notification settings DAA 21CSC204J: Sem-4 / A\n\nNEW ANNOUNCEMENT\n\nCT-1 is on Monday.",
});

describe.skipIf(process.platform !== "darwin")("classroom.sh", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "acadkit-classroom-"));
  const mail = path.join(dir, "V10");
  const index = path.join(mail, "MailData", "Envelope Index");
  const inbox = path.join(mail, "COLLEGE", "INBOX.mbox", "STORE", "Data", "1", "Messages");
  const bin = path.join(mail, "COLLEGE", "[Gmail].mbox", "Bin.mbox", "STORE", "Data", "1", "Messages");
  const state = path.join(dir, "state");
  mkdirSync(path.dirname(index), { recursive: true });
  mkdirSync(inbox, { recursive: true });
  mkdirSync(bin, { recursive: true });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const sql = (statements: string) => {
    expect(spawnSync("/usr/bin/sqlite3", [index, statements], { encoding: "utf8" }).stderr).toBe("");
  };
  const run = () => {
    const r = spawnSync("/bin/bash", [SCRIPT], {
      encoding: "utf8",
      env: { ...process.env, CLASSROOM_MAIL_DIR: mail, CLASSROOM_STATE: state, CLASSROOM_DRY_RUN: "1" },
    });
    const out = r.stdout.split("\n").find((l) => l.startsWith("{"));
    return { ...r, plan: out ? JSON.parse(out) : null, cursor: JSON.parse(readFileSync(path.join(state, "cursor.json"), "utf8")) };
  };
  const posts = () => readFileSync(path.join(state, "posts.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));

  sql(`
    create table addresses (ROWID integer primary key, address text);
    create table messages (ROWID integer primary key, sender integer);
    insert into addresses values (1, '${FROM}'), (2, 'someone@classroom.google.com.example.net'), (3, 'alerts@icicibank.com');
    insert into messages values (500, 1);
  `);

  it("starts after the newest email, reading none of the past", () => {
    const r = run();
    expect(r.status).toBe(0);
    expect(r.cursor).toEqual({ mail: 500, mailPending: [] });
  });

  it("suggests an assignment's deadline and an announced test, keeps every post once, and ignores other senders", () => {
    sql(`insert into messages values (501, 1), (502, 1), (503, 2), (504, 3), (505, 1);`);
    writeFileSync(path.join(inbox, "501.emlx"), ASSIGNMENT);
    writeFileSync(path.join(inbox, "502.emlx"), ANNOUNCEMENT);
    writeFileSync(path.join(inbox, "503.emlx"), ASSIGNMENT);
    writeFileSync(path.join(inbox, "504.emlx"), ASSIGNMENT);
    // 505: the announcement deleted to the Bin, a second copy of the same email
    writeFileSync(path.join(bin, "505.emlx"), ANNOUNCEMENT);

    const r = run();
    expect(r.status).toBe(0);
    expect(r.plan.posts).toEqual([
      { kind: "assignment", title: "Lab 3 record", code: "21CSC204J", due: "2027-01-15T23:59:00+05:30" },
      { kind: "announcement", title: "CT-1 on Monday", code: "21CSC204J", due: null },
    ]);
    expect(r.plan.suggestions.map((s: { payload: { label: string } }) => s.payload.label)).toEqual(["Lab 3 record", "CT-1"]);
    expect(r.cursor).toEqual({ mail: 505, mailPending: [] });
    expect(posts().map((p) => p.title)).toEqual(["Lab 3 record", "CT-1 on Monday"]);
  });

  it("waits for an email whose file Mail hasn't written, and reads nothing twice", () => {
    sql(`insert into messages values (506, 1);`);
    expect(run().cursor).toMatchObject({ mail: 506, mailPending: [{ id: 506 }] });
    writeFileSync(
      path.join(inbox, "506.partial.emlx"),
      emlx({ subject: 'New question: "Which sort is stable?"', id: "<a3@classroom.google.com>", from: FROM, plain: "Notification settings DAA NEW QUESTION Due tomorrow" })
    );
    const r = run();
    expect(r.plan.posts.map((p: { title: string }) => p.title)).toEqual(["Which sort is stable?"]);
    expect(r.cursor).toEqual({ mail: 506, mailPending: [] });
    expect(run().plan.posts).toEqual([]);
  });

  it("keeps a material for its subject's page in Study, with the link into Classroom", () => {
    sql(`insert into messages values (507, 1);`);
    writeFileSync(
      path.join(inbox, "507.emlx"),
      emlx({
        subject: 'New material: "Unit 2 notes"',
        id: "<a4@classroom.google.com>",
        from: FROM,
        date: "Tue, 12 Jan 2027 10:00:00 +0530",
        plain: "Notification settings DAA 21CSC204J: Sem-4 / A\n\nNEW MATERIAL\n\nUnit 2 notes\n\nOpen https://classroom.google.com/c/AAA/m/BBB/details?hl=en",
      })
    );
    const r = run();
    expect(r.plan.suggestions).toEqual([]);
    expect(r.plan.materials).toEqual([
      {
        device_id: "dry",
        message_id: "<a4@classroom.google.com>",
        kind: "material",
        subject_code: "21CSC204J",
        class_name: "DAA 21CSC204J: Sem-4 / A",
        title: "Unit 2 notes",
        link: "https://classroom.google.com/c/AAA/m/BBB/details",
        posted_at: "2027-01-12T04:30:00.000Z",
      },
    ]);
  });

  it("leaves no copy of an email in the state folder but the posts it kept", () => {
    expect(existsSync(path.join(state, "mail-in"))).toBe(false);
    expect(existsSync(path.join(state, "mail-ids"))).toBe(false);
    expect(posts()).toHaveLength(4);
  });
});
