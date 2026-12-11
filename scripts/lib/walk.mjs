/** The study folder's files, as the sync and the search evaluation see them. */
import { readdir } from "node:fs/promises";
import path from "node:path";

/** Past this, a file stays off Study (reported as too big). */
export const MAX_FILE_BYTES = 50 * 1024 * 1024;

/** Every file under `root`, relative to it. Hidden files, `_` folders (the scan's sources) and Office lock files stay out. */
export async function walk(root, rel = "") {
  const out = [];
  for (const entry of await readdir(path.join(root, rel), { withFileTypes: true })) {
    const name = entry.name;
    if (name.startsWith(".") || name.startsWith("_") || name.startsWith("~$")) continue;
    const child = rel ? `${rel}/${name}` : name;
    if (entry.isDirectory()) out.push(...(await walk(root, child)));
    else if (entry.isFile()) out.push(child);
  }
  return out;
}
