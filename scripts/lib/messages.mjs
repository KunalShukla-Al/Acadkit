/**
 * Rows from Messages' chat.db, as sqlite3 prints them for scripts/mac/money-texts.sh: the
 * message's text, and when it arrived.
 */

/** Messages counts time from 1 Jan 2001: in nanoseconds now, in seconds on old rows. */
const APPLE_EPOCH = Date.UTC(2001, 0, 1);

/** When a message arrived, as an ISO moment. */
export function appleTime(date) {
  const n = Number(date);
  return new Date(APPLE_EPOCH + (n > 1e12 ? n / 1e6 : n * 1000)).toISOString();
}

/**
 * The string inside an attributedBody blob, given as hex. macOS archives it with NSArchiver:
 * after the NSString class name comes `+`, then the length in bytes (one byte, or 0x81 and two
 * bytes, or 0x82 and four, little-endian), then the UTF-8 text. Null when the blob holds none.
 */
export function bodyText(hex) {
  if (!hex) return null;
  const b = Buffer.from(hex, "hex");
  const name = b.indexOf("NSString");
  if (name < 0) return null;
  const plus = b.indexOf("+", name);
  if (plus < 0 || plus - name > 16) return null;
  let at = plus + 1;
  let length = b[at];
  if (length === 0x81) {
    length = b.readUInt16LE(at + 1);
    at += 3;
  } else if (length === 0x82) {
    length = b.readUInt32LE(at + 1);
    at += 5;
  } else at += 1;
  if (at + length > b.length) return null;
  return b.subarray(at, at + length).toString("utf8");
}

/** A message's text: `text`, or the blob where macOS leaves `text` empty or a placeholder. */
export function messageText(row) {
  const text = row.text?.replace(/￼/g, "").trim();
  return text || bodyText(row.body)?.trim() || null;
}
