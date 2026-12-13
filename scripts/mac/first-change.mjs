/**
 * The tick's "changed since the last sync?" (scripts/mac/auto-sync.sh): reads find's paths on
 * stdin and prints the first one the sync would see, by the watcher's own rule (ignored() in
 * watch.mjs). A folder named on the command line counts as itself changed: deleting a file at
 * its top updates its time.
 *
 *   find <folders> -newer <stamp> | node scripts/mac/first-change.mjs <folders>
 */
import path from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { ignored } from "./watch.mjs";

/** The first of `lines` (absolute paths) inside one of `roots` that isn't ignored, or null. */
export function firstChange(lines, roots) {
  for (const line of lines) {
    const root = roots.find((r) => line === r || line.startsWith(r + path.sep));
    if (!root) continue;
    const rel = path.relative(root, line);
    if (!rel || !ignored(rel)) return line;
  }
  return null;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const roots = process.argv.slice(2).map((r) => path.resolve(r));
  for await (const line of createInterface({ input: process.stdin })) {
    if (firstChange([line], roots)) {
      console.log(line);
      process.exit(0);
    }
  }
}
