/**
 * What scripts/mac/mail-store.sh left in a job's state folder, for the jobs that read Mail
 * (scripts/money.mjs, scripts/classroom.mjs): mail-ids, the ids past the cursor, and mail-in,
 * their files. An email whose file Mail hasn't written yet waits a day for it, then is let go.
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const DAY = 86_400_000;

/** Why a store's sqlite3 failed, or null when it didn't. */
export async function storeFailure(status, errPath, store) {
  if (status === "0") return null;
  const why = (await readFile(errPath, "utf8").catch(() => "")).trim();
  return /authorization denied|unable to open/i.test(why)
    ? `${store} is closed to /bin/bash: turn on Full Disk Access for it`
    : `${store}: ${why.slice(0, 100) || `sqlite3 exited ${status}`}`;
}

/**
 * The emails copied this run, and the cursor's next `mail` and `mailPending`. On the first run
 * mail-ids holds only the newest id, which the cursor starts after.
 */
export async function copiedEmails({ dir, cursor, first, now, job }) {
  const ids = (await readFile(path.join(dir, "mail-ids"), "utf8").catch(() => "")).split(/\s+/).filter(Boolean).map(Number);
  if (first) return { files: [], patch: { mail: ids[0] ?? 0, mailPending: [] } };
  const copied = new Set(await readdir(path.join(dir, "mail-in")).catch(() => []));
  const since = new Map((cursor.mailPending ?? []).map((p) => [p.id, p.since]));
  const files = [];
  const pending = [];
  for (const id of ids) {
    const name = [`${id}.emlx`, `${id}.partial.emlx`].find((n) => copied.has(n));
    if (name) files.push(await readFile(path.join(dir, "mail-in", name)));
    else if (now - Date.parse(since.get(id) ?? now.toISOString()) < DAY) pending.push({ id, since: since.get(id) ?? now.toISOString() });
    else console.error(`${now.toISOString()} ${job}: email ${id} never reached Mail's store, let go`);
  }
  return { files, patch: { mail: Math.max(cursor.mail ?? 0, ...ids), mailPending: pending } };
}
