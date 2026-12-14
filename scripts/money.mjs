#!/usr/bin/env node
/**
 * ICICI's new texts, emails and statements into Money. scripts/mac/money.sh copies what node
 * can't open (Messages, Mail, statements in Downloads) into the state folder; this parses what it
 * left, uploads the payments and moves the cursors. A statement adds only rows from the day Money
 * started reading. A message no template matches stays in unread.jsonl on this Mac, and the phone
 * hears only when it arrived (docs/money.md).
 *
 *   MONEY_STATE      the folder with cursor.json, unread.jsonl and what money.sh left
 *   MONEY_DRY_RUN=1  print what would be uploaded instead; the cursors still move
 */
import { appendFile, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { reportJobs } from "./lib/jobs.mjs";
import { macClient } from "./lib/mac-client.mjs";
import { indianDay, keepWaiting, planUpload, readEmails, readTexts, unreadTimes, uploadEvents } from "./lib/money.mjs";
import { balanced, readStatement } from "./lib/statement.mjs";
import { parseStatementRow, toISO } from "../packages/core/src/icici.ts";

const DAY = 86_400_000;
const dir = process.env.MONEY_STATE;
const dry = process.env.MONEY_DRY_RUN === "1";
const url = process.env.VITE_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const pin = process.env.STUDY_PIN;
if (!dir || (!dry && (!url || !key || !/^\d{4}$/.test(pin ?? "")))) {
  console.error("Run through scripts/mac/money.sh, with VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and STUDY_PIN in .env.local.");
  process.exit(1);
}
const supabase = dry ? null : macClient(url, key);
const file = (name) => path.join(dir, name);
const now = new Date();

/** Why a store's sqlite3 failed, or null when it didn't. */
async function failure(status, errFile, store) {
  if (status === "0") return null;
  const why = (await readFile(file(errFile), "utf8").catch(() => "")).trim();
  return /authorization denied|unable to open/i.test(why)
    ? `${store} is closed to /bin/bash: turn on Full Disk Access for it`
    : `${store}: ${why.slice(0, 100) || `sqlite3 exited ${status}`}`;
}

async function texts(cursor) {
  const raw = await readFile(file("texts.json"), "utf8").catch(() => "");
  const rows = raw.trim() ? JSON.parse(raw) : [];
  if (rows[0]?.start !== undefined) return { items: [], unknown: [], patch: { texts: rows[0].start } };
  const { items, unknown, last } = readTexts(rows);
  return { items, unknown, patch: { texts: Math.max(last, cursor.texts ?? 0) } };
}

/** An email whose file Mail hasn't written waits a day for it, then is let go. */
async function mail(cursor) {
  const ids = (await readFile(file("mail-ids"), "utf8").catch(() => "")).split(/\s+/).filter(Boolean).map(Number);
  if (process.env.MONEY_MAIL_FIRST === "1") return { items: [], unknown: [], patch: { mail: ids[0] ?? 0, mailPending: [] } };
  const copied = new Set(await readdir(file("mail-in")).catch(() => []));
  const since = new Map((cursor.mailPending ?? []).map((p) => [p.id, p.since]));
  const files = [];
  const pending = [];
  for (const id of ids) {
    const name = [`${id}.emlx`, `${id}.partial.emlx`].find((n) => copied.has(n));
    if (name) files.push(await readFile(file(path.join("mail-in", name))));
    else if (now - Date.parse(since.get(id) ?? now.toISOString()) < DAY) pending.push({ id, since: since.get(id) ?? now.toISOString() });
    else console.error(`${now.toISOString()} money: email ${id} never reached Mail's store, let go`);
  }
  const { items, unknown } = readEmails(files, now.toISOString());
  return { items, unknown, patch: { mail: Math.max(cursor.mail ?? 0, ...ids), mailPending: pending } };
}

/** Statements money.sh copied from Downloads: their rows from `since`, the day Money started reading. */
async function statements(cursor) {
  const since = cursor.since ?? indianDay(now.toISOString());
  const names = (await readdir(file("statements-in")).catch(() => [])).filter((n) => n.toLowerCase().endsWith(".pdf"));
  const items = [];
  const unknown = [];
  for (const name of names) {
    let rows;
    try {
      rows = await readStatement(await readFile(file(path.join("statements-in", name))));
    } catch (err) {
      console.error(`${now.toISOString()} money: couldn't read the statement ${name}: ${err.message}`);
      continue;
    }
    if (!balanced(rows)) {
      console.error(`${now.toISOString()} money: the statement ${name} didn't read whole (its balances don't follow), so none of it was added`);
      continue;
    }
    for (const row of rows) {
      if ((toISO(row.date) ?? "") < since) continue;
      const entry = parseStatementRow(row);
      if (entry) items.push({ event: { type: "entry", entry }, at: now.toISOString() });
      else unknown.push({ at: now.toISOString(), text: row.remarks });
    }
  }
  return { items, unknown, patch: { since } };
}

async function run() {
  const cursor = JSON.parse(await readFile(file("cursor.json"), "utf8").catch(() => "null")) ?? {};
  const problems = [];
  const read = [];
  for (const [status, errFile, store, source, reader] of [
    [process.env.MONEY_TEXTS_STATUS, "texts.err", "Messages", "text", texts],
    [process.env.MONEY_MAIL_STATUS, "mail.err", "Mail", "email", mail],
  ]) {
    const problem = await failure(status, errFile, store);
    if (problem) problems.push(problem);
    else read.push({ source, ...(await reader(cursor)) });
  }
  read.push({ source: "statement", ...(await statements(cursor)) });

  // Waiting confirmations ride with the first batch; a confirmation's source never reaches a row.
  let waiting = keepWaiting(cursor.waiting ?? [], now.getTime());
  const added = [];
  const left = [];
  for (const { source, items } of read) {
    const batch = [...items, ...waiting];
    waiting = [];
    if (dry) {
      const plan = planUpload(pin ?? "dry", batch, source);
      console.log(JSON.stringify({ source, entries: plan.entries, upcoming: plan.upcoming, subscriptions: plan.subscriptions, ends: plan.ends }));
      left.push(...plan.confirms);
    } else if (batch.length) {
      const result = await uploadEvents({ supabase, pin, items: batch, source });
      added.push(...result.added);
      left.push(...result.waiting);
    }
  }
  left.push(...waiting);

  const unknown = read.flatMap(({ source, unknown }) => unknown.map((u) => ({ ...u, source })));
  if (unknown.length) {
    await appendFile(file("unread.jsonl"), unknown.map((u) => JSON.stringify(u) + "\n").join(""));
    if (!dry) {
      const lines = (await readFile(file("unread.jsonl"), "utf8")).trim().split("\n").map((l) => JSON.parse(l));
      const { error } = await supabase.storage
        .from("study-files")
        .upload(`${pin}/money-unread.json`, JSON.stringify({ version: 1, at: unreadTimes(lines) }), {
          contentType: "application/json",
          upsert: true,
          cacheControl: "0",
        });
      if (error) console.error(`${now.toISOString()} money: couldn't tell the phone about an unread message: ${error.message}`);
    }
  }

  const next = { ...cursor, ...Object.assign({}, ...read.map((r) => r.patch)), waiting: left };
  await writeFile(file("cursor.json.new"), JSON.stringify(next));
  await rename(file("cursor.json.new"), file("cursor.json"));
  await writeFile(file("mail-pending"), (next.mailPending ?? []).map((p) => p.id).join(","));

  const said = [
    ...problems,
    added.length ? `${added.length} payment${added.length === 1 ? "" : "s"} added` : "",
    unknown.length ? `${unknown.length} message${unknown.length === 1 ? "" : "s"} I couldn't read, in unread.jsonl` : "",
  ].filter(Boolean);
  return { ok: problems.length === 0, note: said.join("; ") };
}

let ran;
try {
  const { ok, note } = await run();
  if (note) (ok ? console.log : console.error)(`${now.toISOString()} money: ${note}`);
  ran = { at: Date.now(), ok, ...(note ? { note: note.slice(0, 140) } : {}) };
} catch (err) {
  console.error(`${now.toISOString()} money: ${err.message}`);
  ran = { at: Date.now(), ok: false, note: String(err.message).slice(0, 140) };
} finally {
  // What money.sh copied out of Messages and Mail goes once it's read.
  await Promise.all(["texts.json", "mail-ids", "mail-in", "statements-in"].map((name) => rm(file(name), { recursive: true, force: true })));
}
if (supabase) await reportJobs({ supabase, pin, ran: { money: ran } });
process.exit(ran.ok ? 0 : 1);
