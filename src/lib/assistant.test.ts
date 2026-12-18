import { describe, expect, it } from "vitest";
import { connectorAddress, setupMessage } from "./assistant";

describe("the assistant's setup", () => {
  it("names the function's address, however the project's ends", () => {
    expect(connectorAddress("https://x.supabase.co/")).toBe("https://x.supabase.co/functions/v1/connect");
  });

  it("tells the assistant where, and to ask for the key outside the chat", () => {
    const message = setupMessage("https://x.supabase.co/functions/v1/connect");
    expect(message).toContain("at https://x.supabase.co/functions/v1/connect\n");
    expect(message).toContain("https://x.supabase.co/functions/v1/connect/openapi.json");
    expect(message).toContain("not in this chat");
    expect(message).not.toMatch(/[0-9a-f]{48}/);
  });
});
