#!/usr/bin/env node
/**
 * Google Classroom's new emails into AcadKit. scripts/mac/classroom.sh copies them out of Mail
 * every 2 minutes, before I delete them; this reads what it left. A new assignment or question
 * with a due date becomes a deadline suggestion the app offers, and every post, announcements
 * too, is kept in posts.jsonl on this Mac (docs/classroom.md).
 *
 *   CLASSROOM_STATE      the folder with cursor.json, posts.jsonl and what classroom.sh left
 *   CLASSROOM_DRY_RUN=1  print the suggestions instead of sending them; the cursor still moves
 */
import { appendFile, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { classroomMaterial, classroomSuggestion, readClassroom } from "./lib/classroom.mjs";
import { readEmlx } from "./lib/emlx.mjs";
import { reportJobs } from "./lib/jobs.mjs";
import { macClient } from "./lib/mac-client.mjs";
import { copiedEmails, storeFailure } from "./lib/mailstore.mjs";

const dir = process.env.CLASSROOM_STATE;
const dry = process.env.CLASSROOM_DRY_RUN === "1";
const url = process.env.VITE_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const pin = process.env.STUDY_PIN;
if (!dir || (!dry && (!url || !key || !/^\d{4}$/.test(pin ?? "")))) {
  console.error("Run through scripts/mac/classroom.sh, with VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and STUDY_PIN in .env.local.");
  process.exit(1);
}
const supabase = dry ? null : macClient(url, key);
const file = (name) => path.join(dir, name);
const now = new Date();
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

async function run() {
  const problem = await storeFailure(process.env.CLASSROOM_MAIL_STATUS ?? "1", file("mail.err"), "Mail");
  if (problem) return { ok: false, note: problem };
  const cursor = JSON.parse(await readFile(file("cursor.json"), "utf8").catch(() => "null")) ?? {};
  const { files, patch } = await copiedEmails({ dir, cursor, first: process.env.CLASSROOM_MAIL_FIRST === "1", now, job: "classroom" });

  let subjects = [];
  if (supabase && files.length) {
    const { data, error } = await supabase.from("subjects").select("code,name,short_name").eq("device_id", pin);
    if (error) throw new Error(`couldn't read the subjects: ${error.message}`);
    subjects = data;
  }

  // Gmail's All Mail holds a second copy of each email, and a deleted one moves to the Bin: one post each.
  const kept = (await readFile(file("posts.jsonl"), "utf8").catch(() => "")).split("\n").filter(Boolean);
  const seen = new Set(kept.map((line) => JSON.parse(line).messageId));
  const posts = [];
  for (const f of files) {
    const post = readClassroom(readEmlx(f), subjects, now);
    if (post.messageId && seen.has(post.messageId)) continue;
    seen.add(post.messageId);
    posts.push(post);
  }
  const rows = posts.map((p) => classroomSuggestion(p, pin ?? "dry")).filter(Boolean);
  const materials = posts.map((p) => classroomMaterial(p, pin ?? "dry")).filter(Boolean);

  let added = 0;
  let shelved = 0;
  if (dry) console.log(JSON.stringify({ posts: posts.map(({ kind, title, code, due }) => ({ kind, title, code, due })), suggestions: rows, materials }));
  else {
    if (rows.length) {
      // Insert-or-ignore: a suggestion I already added or dismissed stays as I left it.
      const { data, error } = await supabase.from("suggestions").upsert(rows, { onConflict: "device_id,key", ignoreDuplicates: true }).select("id");
      if (error) throw new Error(`couldn't send the suggestions: ${error.message}`);
      added = data.length;
    }
    if (materials.length) {
      // Insert-or-ignore too: a material I hid stays hidden only until the email is read again, which it isn't.
      const { data, error } = await supabase.from("classroom_posts").upsert(materials, { onConflict: "device_id,message_id", ignoreDuplicates: true }).select("id");
      if (error) throw new Error(`couldn't send the materials: ${error.message}`);
      shelved = data.length;
    }
  }

  if (posts.length) await appendFile(file("posts.jsonl"), posts.map((p) => JSON.stringify(p) + "\n").join(""));
  const next = { ...cursor, ...patch };
  await writeFile(file("cursor.json.new"), JSON.stringify(next));
  await rename(file("cursor.json.new"), file("cursor.json"));
  await writeFile(file("mail-pending"), next.mailPending.map((p) => p.id).join(","));

  const said = [
    posts.length ? `${plural(posts.length, "post")} kept` : "",
    added ? `${plural(added, "deadline")} suggested` : "",
    shelved ? `${plural(shelved, "material")} for Study` : "",
  ].filter(Boolean);
  return { ok: true, note: said.join("; ") };
}

let ran;
try {
  const { ok, note } = await run();
  if (note) (ok ? console.log : console.error)(`${now.toISOString()} classroom: ${note}`);
  ran = { at: Date.now(), ok, ...(note ? { note: note.slice(0, 140) } : {}) };
} catch (err) {
  console.error(`${now.toISOString()} classroom: ${err.message}`);
  ran = { at: Date.now(), ok: false, note: String(err.message).slice(0, 140) };
} finally {
  // What classroom.sh copied out of Mail goes once it's read; posts.jsonl keeps each post.
  await Promise.all(["mail-ids", "mail-in"].map((name) => rm(file(name), { recursive: true, force: true })));
}
if (supabase) await reportJobs({ supabase, pin, ran: { classroom: ran } });
process.exit(ran.ok ? 0 : 1);
