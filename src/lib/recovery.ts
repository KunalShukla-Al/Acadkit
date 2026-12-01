/**
 * The return half of a password reset: what the emailed link brings back.
 *
 * Supabase's reset link verifies the token, then redirects to `/recover` with
 * the session in the fragment (`#access_token=…&refresh_token=…&type=recovery`)
 * or the failure (`#error=…&error_code=otp_expired&…`). A custom email template
 * can link straight here with `?token_hash=…&type=recovery` instead. When the
 * redirect address isn't on the project's allow-list, Supabase falls back to
 * the site root, so a recovery fragment counts on any path.
 */

export const RECOVER_PATH = "/recover";

export type RecoveryReturn =
  | { kind: "session"; refreshToken: string }
  | { kind: "token-hash"; tokenHash: string }
  | { kind: "failed"; reason: "expired" | "invalid" };

/** Where the reset email's link should land. */
export function recoveryRedirect(origin: string): string {
  return origin.replace(/\/+$/, "") + RECOVER_PATH;
}

/** What a reset link brought back, or null when this URL isn't one. */
export function readRecoveryReturn(url: Pick<Location, "pathname" | "hash" | "search">): RecoveryReturn | null {
  const hash = new URLSearchParams(url.hash.replace(/^#/, ""));
  const query = new URLSearchParams(url.search);
  const onRecover = url.pathname.replace(/\/+$/, "") === RECOVER_PATH;
  const param = (key: string) => hash.get(key) ?? query.get(key);

  const errorCode = param("error_code");
  if (errorCode || (onRecover && param("error"))) {
    return { kind: "failed", reason: errorCode === "otp_expired" ? "expired" : "invalid" };
  }

  const refreshToken = hash.get("refresh_token");
  if (hash.get("type") === "recovery" && hash.get("access_token") && refreshToken) {
    return { kind: "session", refreshToken };
  }

  const tokenHash = query.get("token_hash");
  if (tokenHash && query.get("type") === "recovery") return { kind: "token-hash", tokenHash };

  // On /recover itself, anything else is a link that lost its tail on the way.
  return onRecover ? { kind: "failed", reason: "invalid" } : null;
}
