import { describe, expect, it } from "vitest";
import { readRecoveryReturn, recoveryRedirect } from "@/lib/recovery";

const at = (href: string) => {
  const u = new URL(href, "https://acadkit.test");
  return { pathname: u.pathname, hash: u.hash, search: u.search };
};

describe("readRecoveryReturn", () => {
  it("reads the session Supabase's reset link sends back", () => {
    expect(readRecoveryReturn(at("/recover#access_token=a.b.c&refresh_token=r1&expires_in=3600&token_type=bearer&type=recovery"))).toEqual({
      kind: "session",
      refreshToken: "r1",
    });
  });

  it("reads it on the site root too, where Supabase lands when /recover isn't allow-listed", () => {
    expect(readRecoveryReturn(at("/#access_token=a&refresh_token=r2&type=recovery"))).toEqual({ kind: "session", refreshToken: "r2" });
  });

  it("reads a token hash from a custom email template", () => {
    expect(readRecoveryReturn(at("/recover?token_hash=h1&type=recovery"))).toEqual({ kind: "token-hash", tokenHash: "h1" });
  });

  it("tells an expired or used link from a broken one", () => {
    expect(readRecoveryReturn(at("/recover#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired"))).toEqual({
      kind: "failed",
      reason: "expired",
    });
    expect(readRecoveryReturn(at("/#error=server_error&error_code=unexpected_failure"))).toEqual({ kind: "failed", reason: "invalid" });
    expect(readRecoveryReturn(at("/recover?error=access_denied"))).toEqual({ kind: "failed", reason: "invalid" });
  });

  it("treats /recover with its tail cut off as a broken link", () => {
    expect(readRecoveryReturn(at("/recover"))).toEqual({ kind: "failed", reason: "invalid" });
    expect(readRecoveryReturn(at("/recover#access_token=a&type=recovery"))).toEqual({ kind: "failed", reason: "invalid" });
  });

  it("ignores ordinary pages and other fragments", () => {
    expect(readRecoveryReturn(at("/"))).toBeNull();
    expect(readRecoveryReturn(at("/desk/practice#top"))).toBeNull();
    expect(readRecoveryReturn(at("/#access_token=a&refresh_token=r&type=signup"))).toBeNull();
  });
});

describe("recoveryRedirect", () => {
  it("points at /recover on this origin", () => {
    expect(recoveryRedirect("https://acadkit.test")).toBe("https://acadkit.test/recover");
    expect(recoveryRedirect("http://127.0.0.1:3000/")).toBe("http://127.0.0.1:3000/recover");
  });
});
