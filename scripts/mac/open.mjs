import { spawn } from "node:child_process";
import { statSync } from "node:fs";
import { homedir } from "node:os";
import { resolveRequest } from "../lib/deletions.mjs";
import { placeOf, studyRoots } from "../lib/roots.mjs";

/**
 * Open on the Mac: a file's long-press menu on the phone asks (migration 071), and the Mac opens
 * the file the way a double-click in the Finder would. The path goes through the same checks as a
 * delete (resolveRequest): inside the study folder, links included, and nothing the sync never
 * uploads.
 */

/** Where the file the phone named is on this Mac, or why it can't be opened. */
export function openTarget(rel, env, home = homedir()) {
  const { dir, extras } = studyRoots(env, home);
  const at = placeOf(rel, dir, extras);
  const target = resolveRequest(at.dir, at.rel);
  if (target.error) return target;
  try {
    if (!statSync(target.full).isFile()) return { error: "not a file" };
  } catch {
    return { error: "not in the study folder any more" };
  }
  return target;
}

/** Open `rel` from the phone's request, and say what happened in the sync log. */
export function openFromPhone(rel, env, { log = console.log, run = spawn, home = homedir() } = {}) {
  const target = openTarget(rel, env, home);
  if (target.error) return log(`can't open ${rel}: ${target.error}`);
  const child = run("/usr/bin/open", [target.full], { stdio: "ignore", detached: true });
  child.on?.("error", (err) => log(`can't open ${rel}: ${err.message}`));
  child.unref?.();
  log(`opened ${rel}`);
}
