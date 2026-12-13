/**
 * Tab-separated files as Python's csv module writes them (_src/pyq_dataset): a field holding
 * a quote, tab or line break comes wrapped in quotes, with its own quotes doubled.
 */
import { readFile } from "node:fs/promises";

/** The rows of `text`, each an object keyed by the header line. */
export function parseTsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') field += c, i++;
      else quoted = false;
    } else if (c === '"' && field === "") quoted = true;
    else if (c === "\t") row.push(field), (field = "");
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field), rows.push(row), (row = []), (field = "");
    } else field += c;
  }
  if (field || row.length) row.push(field), rows.push(row);
  const [head, ...body] = rows.filter((r) => r.length > 1 || r[0]);
  return head ? body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""]))) : [];
}

export const readTsv = async (file) => parseTsv(await readFile(file, "utf8"));
