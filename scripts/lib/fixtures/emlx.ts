/** An .emlx as Mail writes one: the byte count, the MIME message, then Mail's plist. For tests. */

/** Quoted-printable, as mail clients write it: non-ASCII and `=` as =XX, lines kept under 76. */
function qp(text: string): string {
  let line = "";
  const lines: string[] = [];
  for (const byte of Buffer.from(text, "utf8")) {
    const char = byte >= 0x20 && byte < 0x7f && byte !== 0x3d ? String.fromCharCode(byte) : `=${byte.toString(16).toUpperCase().padStart(2, "0")}`;
    if (line.length + char.length > 75) {
      lines.push(`${line}=`);
      line = "";
    }
    line += char;
  }
  return [...lines, line].join("\r\n");
}

export interface Email {
  subject: string;
  date?: string;
  id?: string;
  from?: string;
  plain?: string;
  html?: string;
}

export function emlx({ subject, date = "Sun, 13 Dec 2026 14:05:00 +0530", id = "<1@icicibank.com>", from = "alerts@icicibank.com", plain, html }: Email): Buffer {
  const parts: string[] = [];
  if (plain !== undefined) parts.push(`Content-Type: text/plain; charset="utf-8"\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n${qp(plain)}`);
  if (html !== undefined)
    parts.push(
      `Content-Type: text/html; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${Buffer.from(html, "utf8").toString("base64").replace(/.{76}/g, "$&\r\n")}`
    );
  parts.push(`Content-Type: application/pdf; name="statement.pdf"\r\nContent-Disposition: attachment\r\nContent-Transfer-Encoding: base64\r\n\r\nJVBERi0xLjQK`);
  const message =
    `From: ICICI Bank <${from}>\r\nSubject: ${subject}\r\nDate: ${date}\r\nMessage-ID: ${id}\r\nMIME-Version: 1.0\r\n` +
    `Content-Type: multipart/mixed; boundary="outer"\r\n\r\n--outer\r\nContent-Type: multipart/alternative; boundary="inner"\r\n\r\n` +
    parts.slice(0, -1).map((p) => `--inner\r\n${p}\r\n`).join("") +
    `--inner--\r\n--outer\r\n${parts.at(-1)}\r\n--outer--\r\n`;
  const bytes = Buffer.from(message, "utf8");
  return Buffer.concat([
    Buffer.from(`${bytes.length}\n`),
    bytes,
    Buffer.from('<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict><key>flags</key><integer>8590195713</integer></dict></plist>\n'),
  ]);
}
