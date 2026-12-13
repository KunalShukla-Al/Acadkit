/** The study folder's files, as the sync and the search evaluation see them. */
import { readdir } from "node:fs/promises";
import path from "node:path";

/** Past this, a file stays off Study (reported as too big). */
export const MAX_FILE_BYTES = 50 * 1024 * 1024;

/** A page's fonts or a zipped copy of a folder: build output, never study material. */
export function isAsset(name) {
  return /\.(?:ttf|otf|woff2?|eot|zip)$/i.test(name);
}

/**
 * Every file under `root`, relative to it. Hidden files, `_` folders (the
 * scan's sources and build assets), Office lock files, fonts and archives
 * stay out.
 */
export async function walk(root, rel = "") {
  const out = [];
  for (const entry of await readdir(path.join(root, rel), { withFileTypes: true })) {
    const name = entry.name;
    if (name.startsWith(".") || name.startsWith("_") || name.startsWith("~$")) continue;
    const child = rel ? `${rel}/${name}` : name;
    if (entry.isDirectory()) out.push(...(await walk(root, child)));
    else if (entry.isFile() && !isAsset(name)) out.push(child);
  }
  return out;
}
