/**
 * Mail's .emlx files, read as far as Money needs: the subject, when it was sent, the Message-ID,
 * and the body as plain text on one line, the way ICICI's templates expect it
 * (packages/core/src/icici.ts). An .emlx is the message's byte count on the first line, the
 * message itself, then a plist of Mail's flags.
 */

/** `bytes` in `charset`, as UTF-8 when the charset is one Node doesn't know. */
function decodeBytes(bytes, charset = "utf-8") {
  try {
    return new TextDecoder(charset.toLowerCase()).decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

function quotedPrintable(text) {
  const soft = text.replace(/=\r?\n/g, "");
  const bytes = [];
  for (let i = 0; i < soft.length; i++) {
    const hex = soft[i] === "=" ? soft.slice(i + 1, i + 3) : "";
    if (/^[0-9A-Fa-f]{2}$/.test(hex)) {
      bytes.push(parseInt(hex, 16));
      i += 2;
    } else bytes.push(...Buffer.from(soft[i], "latin1"));
  }
  return Buffer.from(bytes);
}

/** A header's =?charset?B|Q?…?= words decoded; words side by side join without the space between. */
export function decodeWords(value) {
  return value
    .replace(/(=\?[^?]+\?[BbQq]\?[^?]*\?=)\s+(?==\?)/g, "$1")
    .replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g, (_, charset, enc, text) =>
      decodeBytes(enc.toUpperCase() === "B" ? Buffer.from(text, "base64") : quotedPrintable(text.replace(/_/g, " ")), charset)
    );
}

/** Headers (names in lower case, folded lines joined) and the body, from one part's bytes. */
function split(raw) {
  // latin1 keeps one character per byte, so offsets in the string are offsets in the bytes
  const text = raw.toString("latin1");
  const gap = /\r?\n\r?\n/.exec(text);
  const head = gap ? text.slice(0, gap.index) : text;
  const body = gap ? raw.subarray(gap.index + gap[0].length) : Buffer.alloc(0);
  const headers = {};
  for (const line of head.replace(/\r?\n[ \t]+/g, " ").split(/\r?\n/)) {
    const colon = line.indexOf(":");
    if (colon > 0) headers[line.slice(0, colon).trim().toLowerCase()] ??= line.slice(colon + 1).trim();
  }
  return { headers, body };
}

/** A header's parameter, such as the boundary or charset of Content-Type. */
const param = (value = "", name) => new RegExp(`;\\s*${name}="?([^";]+)"?`, "i").exec(value)?.[1];

/** The text parts of a message, depth first: [{ type, text }]. Attachments are left out. */
function textParts(raw) {
  const { headers, body } = split(raw);
  const type = (headers["content-type"] ?? "text/plain").split(";")[0].trim().toLowerCase();
  if (type.startsWith("multipart/")) {
    const boundary = param(headers["content-type"], "boundary");
    if (!boundary) return [];
    const text = body.toString("latin1");
    return text
      .split(`--${boundary}`)
      .slice(1)
      .filter((part) => !part.startsWith("--"))
      .flatMap((part) => textParts(Buffer.from(part.replace(/^\r?\n/, ""), "latin1")));
  }
  if (!type.startsWith("text/") || /^attachment/i.test(headers["content-disposition"] ?? "")) return [];
  const encoding = (headers["content-transfer-encoding"] ?? "").toLowerCase();
  const bytes =
    encoding === "base64"
      ? Buffer.from(body.toString("latin1").replace(/\s+/g, ""), "base64")
      : encoding === "quoted-printable"
        ? quotedPrintable(body.toString("latin1"))
        : body;
  return [{ type, text: decodeBytes(bytes, param(headers["content-type"], "charset")) }];
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", ndash: "–", mdash: "—", hellip: "…", bull: "•", copy: "©", reg: "®" };

/** HTML as the text a reader sees: no scripts or styles, tags as spaces, entities decoded. */
export function htmlText(html) {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name) => {
      if (name[0] === "#") return String.fromCodePoint(name[1].toLowerCase() === "x" ? parseInt(name.slice(2), 16) : Number(name.slice(1)));
      return ENTITIES[name.toLowerCase()] ?? whole;
    });
}

/** Every link in the email: the HTML part's hrefs and the URLs written out in the plain part. */
function linksOf(plain, html) {
  const hrefs = html ? [...html.matchAll(/href\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1].replace(/&amp;/g, "&")) : [];
  const written = plain ? [...plain.matchAll(/https?:\/\/[^\s<>"')\]]+/g)].map((m) => m[0]) : [];
  return [...new Set([...hrefs, ...written])];
}

/** The parts of an .emlx Money and Classroom read. `at` is null when the Date header is missing or unreadable. */
export function readEmlx(file) {
  const newline = file.indexOf(0x0a);
  const length = Number(file.subarray(0, newline).toString("latin1").trim());
  const raw = file.subarray(newline + 1, Number.isFinite(length) && length > 0 ? newline + 1 + length : undefined);
  const { headers } = split(raw);
  const parts = textParts(raw);
  const plain = parts.find((p) => p.type === "text/plain");
  const html = parts.find((p) => p.type === "text/html");
  const body = plain ? plain.text : html ? htmlText(html.text) : "";
  const at = Date.parse(headers.date ?? "");
  return {
    subject: decodeWords(headers.subject ?? "").replace(/\s+/g, " ").trim(),
    at: Number.isNaN(at) ? null : new Date(at).toISOString(),
    messageId: headers["message-id"] ?? null,
    body: body.replace(/\s+/g, " ").trim(),
    links: linksOf(plain?.text, html?.text),
  };
}
