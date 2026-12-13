#!/usr/bin/env node
/**
 * ICICI's new texts into Money. scripts/mac/money-texts.sh reads them from Messages and pipes
 * sqlite3's JSON here. Payments go to Supabase. A text no template matches stays in unread.jsonl
 * on this Mac, and the phone hears only when it arrived (docs/money.md).
 *
 *   MONEY_STATE      the folder with cursor.json and unread.jsonl
 *   MONEY_DRY_RUN=1  print what would be uploaded instead; the cursor still moves
 */
import { appendFile, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { text } from "node:stream/consumers";
import { reportJobs } from "./lib/jobs.mjs";
import { macClient } from "./lib/mac-client.mjs";
import { keepWaiting, planUpload, readTexts, unreadTimes, uploadEvents } from "./lib/money.mjs";

const dir = process.env.MONEY_STATE;
const dry = process.env.MONEY_DRY_RUN === "1";
const url = process.env.VITE_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const pin = process.env.STUDY_PIN;
if (!dir || (!dry && (!url || !key || !/^\d{4}$/.test(pin ?? "")))) {
  console.error("Run through scripts/mac/money-texts.sh, with VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and STUDY_PIN in .env.local.");
  process.exit(1);
}
const supabase = dry ? null : macClient(url, key);
const cursorFile = path.join(dir, "cursor.json");
const unreadFile = path.join(dir, "unread.jsonl");

async function saveCursor(cursor) {
  await writeFile(`${cursorFile}.new`, JSON.stringify(cursor));
  await rename(`${cursorFile}.new`, cursorFile);
}

async function run() {
  const input = await text(process.stdin);
  if (process.env.MONEY_SQLITE_STATUS !== "0") {
    const why = (await readFile(path.join(dir, "sqlite.err"), "utf8").catch(() => "")).trim();
    throw new Error(
      /authorization denied|unable to open/i.test(why)
        ? "Messages is closed to /bin/bash: turn on Full Disk Access for it"
        : `sqlite3 failed: ${why.slice(0, 100)}`
    );
  }
  const rows = input.trim() ? JSON.parse(input) : [];
  const cursor = JSON.parse(await readFile(cursorFile, "utf8").catch(() => "null"));

  if (rows[0]?.start !== undefined) {
    await saveCursor({ texts: rows[0].start, waiting: [] });
    return `Reading from message ${rows[0].start}`;
  }

  const { items, unknown, last } = readTexts(rows);
  const batch = [...items, ...keepWaiting(cursor?.waiting ?? [])];
  let added = [];
  let waiting = [];
  if (dry) {
    const plan = planUpload(pin ?? "dry", batch, "text");
    console.log(JSON.stringify({ entries: plan.entries, upcoming: plan.upcoming, subscriptions: plan.subscriptions, ends: plan.ends, unknown: unknown.length }));
    waiting = plan.confirms;
  } else if (batch.length) {
    ({ added, waiting } = await uploadEvents({ supabase, pin, items: batch, source: "text" }));
  }

  if (unknown.length) {
    await appendFile(unreadFile, unknown.map((u) => JSON.stringify({ ...u, source: "text" }) + "\n").join(""));
    if (!dry) {
      const lines = (await readFile(unreadFile, "utf8")).trim().split("\n").map((l) => JSON.parse(l));
      const { error } = await supabase.storage
        .from("study-files")
        .upload(`${pin}/money-unread.json`, JSON.stringify({ version: 1, at: unreadTimes(lines) }), {
          contentType: "application/json",
          upsert: true,
          cacheControl: "0",
        });
      if (error) console.error(`money: couldn't tell the phone about an unread text: ${error.message}`);
    }
  }
  await saveCursor({ texts: Math.max(last, cursor?.texts ?? 0), waiting });

  const said = [
    added.length ? `${added.length} payment${added.length === 1 ? "" : "s"} added` : "",
    unknown.length ? `${unknown.length} text${unknown.length === 1 ? "" : "s"} I couldn't read, in unread.jsonl` : "",
  ];
  return said.filter(Boolean).join("; ");
}

let ran;
try {
  const note = await run();
  if (note) console.log(`${new Date().toISOString()} money: ${note}`);
  ran = { at: Date.now(), ok: true, ...(note ? { note } : {}) };
} catch (err) {
  console.error(`${new Date().toISOString()} money: ${err.message}`);
  ran = { at: Date.now(), ok: false, note: String(err.message).slice(0, 140) };
}
if (supabase) await reportJobs({ supabase, pin, ran: { money: ran } });
process.exit(ran.ok ? 0 : 1);
