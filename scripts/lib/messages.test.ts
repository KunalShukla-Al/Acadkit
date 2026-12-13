import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { appleTime, bodyText, messageText } from "./messages.mjs";

// A real attributedBody: ICICI's TRAI broadcast, the same text every customer got.
const BROADCAST = readFileSync(new URL("./fixtures/trai-broadcast.attributedBody.hex", import.meta.url), "utf8").trim();

/** An archive like macOS writes, around `text`, with the length coded as it codes it. */
function blob(text: string): string {
  const body = Buffer.from(text, "utf8");
  const n = body.length;
  const length =
    n < 0x80 ? Buffer.from([n]) : n < 0x10000 ? Buffer.from([0x81, n & 0xff, n >> 8]) : Buffer.concat([Buffer.from([0x82]), Buffer.alloc(4)]);
  if (n >= 0x10000) length.writeUInt32LE(n, 1);
  const head = Buffer.from("040b73747265616d747970656481e803840140848484124e5341747472696275746564537472696e67008484084e534f626a65637400858484084e53537472696e67019484012b", "hex");
  return Buffer.concat([head, length, body, Buffer.from([0x86])]).toString("hex");
}

describe("bodyText", () => {
  it("reads a real blob, whose length takes two bytes", () => {
    expect(bodyText(BROADCAST)).toBe(
      "Calls from ICICI Bank starting with 1600 are official and legitimate. This is as per the Telecom Regulatory Authority of India (TRAI) guidelines."
    );
  });

  it.each([
    ["a one-byte length", "Rs 50.00 debited"],
    ["a two-byte length, with ₹", `₹${"9".repeat(200)}`],
    ["a four-byte length", "x".repeat(70_000)],
  ])("reads %s", (_, text) => {
    expect(bodyText(blob(text))).toBe(text);
  });

  it("gives null for no blob, or one cut short", () => {
    expect(bodyText("")).toBeNull();
    expect(bodyText(null)).toBeNull();
    expect(bodyText(blob("Rs 50.00 debited").slice(0, -20))).toBeNull();
  });
});

describe("messageText", () => {
  it("takes the text column when it holds the text", () => {
    expect(messageText({ text: " Rs 50.00 debited ", body: blob("other") })).toBe("Rs 50.00 debited");
  });

  it("falls back on the blob when the text is empty or the placeholder", () => {
    expect(messageText({ text: null, body: blob("Rs 50.00 debited") })).toBe("Rs 50.00 debited");
    expect(messageText({ text: "￼", body: blob("Rs 50.00 debited") })).toBe("Rs 50.00 debited");
  });

  it("gives null when neither holds any", () => {
    expect(messageText({ text: "", body: "" })).toBeNull();
  });
});

describe("appleTime", () => {
  it("counts from 2001, in nanoseconds or, on old rows, seconds", () => {
    expect(appleTime(787_314_300_000_000_000)).toBe("2025-12-13T10:25:00.000Z");
    expect(appleTime(787_314_300)).toBe("2025-12-13T10:25:00.000Z");
  });
});
