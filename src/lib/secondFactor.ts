import type { Factor, Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";

/**
 * Two-step sign-in: a six-digit code from an authenticator app after the
 * password. The database refuses an account's data to a session that hasn't
 * given one (migration 077), so the app asks for it before anything loads.
 */

/** "aal2" once a code was checked in this session; read from the access token. */
export function sessionLevel(session: Session): "aal1" | "aal2" {
  try {
    const payload = JSON.parse(atob(session.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return payload.aal === "aal2" ? "aal2" : "aal1";
  } catch {
    return "aal1";
  }
}

/** The account's confirmed authenticator, if it has one. */
export function authenticator(session: Session | null): Factor | null {
  return session?.user.factors?.find((f) => f.factor_type === "totp" && f.status === "verified") ?? null;
}

/** Signed in with the password, and the account has an authenticator whose code this session hasn't given yet. */
export function needsCode(session: Session | null): boolean {
  return session != null && authenticator(session) != null && sessionLevel(session) !== "aal2";
}

/** Six digits, whatever the keyboard or a paste added around them. */
export function cleanCode(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, 6);
}

const WRONG_CODE = "That code didn't match. Use the newest one, and check your phone's clock is set automatically.";

function friendly(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("invalid totp") || m.includes("invalid code") || m.includes("expired")) return WRONG_CODE;
  if (m.includes("rate") || m.includes("too many")) return "Too many tries. Give it a minute.";
  if (m.includes("fetch") || m.includes("network")) return "Couldn't reach AcadKit. Check your connection and try again.";
  return message;
}

/** Check a code against the account's authenticator; the session becomes aal2. */
export async function verifyCode(factorId: string, code: string): Promise<void> {
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: cleanCode(code) });
  if (error) throw new Error(friendly(error.message));
}

export interface Enrolment {
  factorId: string;
  /** The QR code, as an image source. */
  qr: string;
  /** The key, for typing in by hand. */
  secret: string;
  /** otpauth:// link: on an iPhone it opens Passwords' code setup. */
  uri: string;
}

/** Start setting up an authenticator. A set-up left unfinished earlier is cleared first. */
export async function startEnrolment(): Promise<Enrolment> {
  const { data: listed } = await supabase.auth.mfa.listFactors();
  for (const f of listed?.all ?? []) {
    if (f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id });
  }
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "AcadKit", issuer: "AcadKit" });
  if (error) throw new Error(friendly(error.message));
  // supabase-js hands the SVG over as a bare data: URL; a "#" inside it would end the image early.
  const comma = data.totp.qr_code.indexOf(",") + 1;
  const qr = data.totp.qr_code.slice(0, comma) + encodeURIComponent(data.totp.qr_code.slice(comma));
  return { factorId: data.id, qr, secret: data.totp.secret, uri: data.totp.uri };
}

/** Turn two-step sign-in off. Asks for nothing more: the session already gave a code. */
export async function removeAuthenticator(factorId: string): Promise<void> {
  const { error } = await supabase.auth.mfa.unenroll({ factorId });
  if (error) throw new Error(friendly(error.message));
  // The session's copy of the account still lists the authenticator until it is refreshed.
  await supabase.auth.refreshSession();
}
