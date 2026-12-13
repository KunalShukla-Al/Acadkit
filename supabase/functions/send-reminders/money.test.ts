import { describe, expect, it } from "vitest";
import { unreadMessages } from "./money.ts";

const NOW = Date.parse("2026-12-13T20:00:00+05:30");

describe("unreadMessages", () => {
  it("says when each unread message came, and nothing of what it said", () => {
    expect(unreadMessages("1234", { version: 1, at: ["2026-12-13T08:35:00.000Z"] }, NOW)).toEqual([
      {
        device_id: "1234",
        kind: "money_unread",
        ref: "money_unread|2026-12-13T08:35:00.000Z",
        title: "A message from ICICI wasn't read",
        body: "It came at 14:05, so no payment was logged from it. It's kept on your Mac.",
        url: "/",
      },
    ]);
  });

  it("names the day for one that came yesterday", () => {
    const [msg] = unreadMessages("1234", { at: ["2026-12-12T17:00:00.000Z"] }, NOW);
    expect(msg.body).toMatch(/^It came at Sat 22:30,/);
  });

  it("leaves out texts past a day, and a file that isn't there", () => {
    expect(unreadMessages("1234", { at: ["2026-12-11T08:35:00.000Z", "not a time"] }, NOW)).toEqual([]);
    expect(unreadMessages("1234", null, NOW)).toEqual([]);
  });
});
