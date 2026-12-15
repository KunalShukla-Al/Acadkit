import { describe, expect, it } from "vitest";
import { decodeWords, htmlText, readEmlx } from "./emlx.mjs";
import { emlx } from "./fixtures/emlx.ts";

const UPI =
  "Dear Customer, You have successfully made a UPI payment of ₹ 630.0 using the iMobile app to A FRIEND . The payment was initiated from your ICICI bank account XXXXXXXX0000 through transaction ID 999999999999 on Aug 07, 2025 at 11:06 PM .";

describe("readEmlx", () => {
  it("reads the subject, the moment it was sent, its id and the plain body", () => {
    const mail = readEmlx(emlx({ subject: "Alert for transaction through ICICI Bank iMobile", plain: `${UPI}\n\n  Regards,\n  ICICI Bank`, html: "<p>ignored</p>" }));
    expect(mail).toEqual({
      subject: "Alert for transaction through ICICI Bank iMobile",
      at: "2026-12-13T08:35:00.000Z",
      messageId: "<1@icicibank.com>",
      body: `${UPI} Regards, ICICI Bank`,
      links: [],
    });
  });

  it("collects the links: the HTML's hrefs and the URLs the plain part writes out", () => {
    const mail = readEmlx(
      emlx({ subject: "x", plain: "Open https://classroom.google.com/c/AAA/m/BBB/details", html: '<a href="https://x.test/r?a=1&amp;b=2">Open</a>' })
    );
    expect(mail.links).toEqual(["https://x.test/r?a=1&b=2", "https://classroom.google.com/c/AAA/m/BBB/details"]);
  });

  it("falls back on the HTML, as the text a reader sees", () => {
    const html = `<html><head><style>p { color: red }</style></head><body><p>Dear Customer,</p><table><tr><td>You have successfully made a UPI payment of &#8377;&nbsp;630.0</td></tr></table><p>to A&amp;B STORE</p></body></html>`;
    expect(readEmlx(emlx({ subject: "x", html })).body).toBe("Dear Customer, You have successfully made a UPI payment of ₹ 630.0 to A&B STORE");
  });

  it("decodes encoded subjects", () => {
    expect(readEmlx(emlx({ subject: "=?UTF-8?B?4oK5IDYzMCBwYWlk?=", plain: "x" })).subject).toBe("₹ 630 paid");
    expect(readEmlx(emlx({ subject: "=?utf-8?Q?Payment_of_=E2=82=B9_630?= =?utf-8?Q?_received?=", plain: "x" })).subject).toBe("Payment of ₹ 630 received");
  });

  it("gives no moment for a missing or unreadable Date", () => {
    expect(readEmlx(emlx({ subject: "x", date: "someday", plain: "x" })).at).toBeNull();
  });

  it("reads a single-part message with no MIME headers", () => {
    const message = Buffer.from("Subject: Hello\r\nDate: Sun, 13 Dec 2026 14:05:00 +0530\r\n\r\nA plain\r\nbody");
    expect(readEmlx(Buffer.concat([Buffer.from(`${message.length}\n`), message]))).toMatchObject({ subject: "Hello", body: "A plain body" });
  });
});

describe("decodeWords", () => {
  it("leaves a plain header alone", () => {
    expect(decodeWords("Transaction alert")).toBe("Transaction alert");
  });
});

describe("htmlText", () => {
  it("keeps an entity it doesn't know as written", () => {
    expect(htmlText("A &unknown; B &lt;C&gt;")).toBe("A &unknown; B <C>");
  });
});
