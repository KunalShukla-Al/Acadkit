import { describe, expect, it, vi } from "vitest";
import type { Session } from "@supabase/supabase-js";

vi.mock("@/lib/supabase", () => ({ supabase: {} }));
const { authenticator, cleanCode, needsCode, sessionLevel } = await import("./secondFactor");

const token = (claims: object) => `h.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.s`;
const factor = (status: "verified" | "unverified") => ({ id: `f-${status}`, factor_type: "totp", status, friendly_name: "AcadKit", created_at: "", updated_at: "" });

function session(aal: string | null, factors: ReturnType<typeof factor>[] = []): Session {
  return { access_token: aal ? token({ sub: "u", aal }) : "not-a-jwt", user: { id: "u", factors } } as unknown as Session;
}

describe("two-step sign-in", () => {
  it("reads the session's level from its token, aal1 when it can't", () => {
    expect(sessionLevel(session("aal2"))).toBe("aal2");
    expect(sessionLevel(session("aal1"))).toBe("aal1");
    expect(sessionLevel(session(null))).toBe("aal1");
  });

  it("asks for a code only when the account has a confirmed authenticator and the session hasn't given one", () => {
    expect(needsCode(null)).toBe(false);
    expect(needsCode(session("aal1"))).toBe(false);
    expect(needsCode(session("aal1", [factor("unverified")]))).toBe(false);
    expect(needsCode(session("aal1", [factor("verified")]))).toBe(true);
    expect(needsCode(session("aal2", [factor("verified")]))).toBe(false);
  });

  it("finds the confirmed authenticator, not a half-done one", () => {
    expect(authenticator(session("aal1", [factor("unverified"), factor("verified")]))?.id).toBe("f-verified");
  });

  it("keeps six digits of whatever was typed or pasted", () => {
    expect(cleanCode(" 123 456 ")).toBe("123456");
    expect(cleanCode("12-34-56-78")).toBe("123456");
  });
});
