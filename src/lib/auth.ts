import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { unsubscribeFromPush } from "@/lib/push";
import { recoveryRedirect, type RecoveryReturn } from "@/lib/recovery";
import { authenticator, needsCode } from "@/lib/secondFactor";

/** Email + password. The only email AcadKit sends is a password-reset link, on request. */

/** Supabase's own floor is 6; this is a nudge, not a policy. */
export const MIN_PASSWORD = 8;

export async function signUp(email: string, password: string): Promise<void> {
  const { error } = await supabase.auth.signUp({
    email: email.trim().toLowerCase(),
    password,
  });
  if (error) throw new Error(friendly(error.message));
}

export async function signIn(email: string, password: string): Promise<void> {
  const { error } = await supabase.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });
  if (error) throw new Error(friendly(error.message));
}

/**
 * Email a password-reset link. It resolves the same way whether or not the
 * address has an account; only a rate limit or a dead connection is worth
 * telling apart, since anything else would say which addresses are registered.
 */
export async function requestPasswordReset(email: string): Promise<void> {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
    redirectTo: recoveryRedirect(window.location.origin),
  });
  if (!error) return;
  if (isAuthRetryableFetchError(error)) throw new Error("Couldn't reach AcadKit. Check your connection and try again.");
  if (isRateLimit(error.message)) throw new Error("Too many attempts. Give it a minute.");
}

/**
 * Turn a reset link's return into a session. Any account already signed in on
 * this device is signed out first, so its data is cleared the way any account
 * change clears it (useAuthReset) instead of lingering under the new one.
 * Resolves to the authenticator whose code must come before a new password
 * can be set, for an account with two-step sign-in.
 */
export async function completeRecovery(link: Exclude<RecoveryReturn, { kind: "failed" }>): Promise<string | null> {
  const { data: current } = await supabase.auth.getSession();
  if (current.session) await supabase.auth.signOut({ scope: "local" });
  const { error } =
    link.kind === "session"
      ? await supabase.auth.refreshSession({ refresh_token: link.refreshToken })
      : await supabase.auth.verifyOtp({ token_hash: link.tokenHash, type: "recovery" });
  if (error) {
    if (isAuthRetryableFetchError(error)) throw new Error("Couldn't reach AcadKit. Check your connection and try again.");
    throw new Error("This link has expired or was already used.");
  }
  const { data } = await supabase.auth.getSession();
  return needsCode(data.session) ? (authenticator(data.session)?.id ?? null) : null;
}

/** Set the signed-in account's password: the last step of a reset. */
export async function setNewPassword(password: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password });
  if (!error) return;
  if (error.message.toLowerCase().includes("different from the old")) throw new Error("Use a password you haven't used here before.");
  throw new Error(friendly(error.message));
}

/** Sign out, taking this device off the account's reminders first. */
export async function signOut(): Promise<void> {
  try {
    const endpoint = await unsubscribeFromPush();
    if (endpoint) await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint);
  } catch {
    // Unsubscribing is best effort; the session still has to end.
  }
  await supabase.auth.signOut();
}

/**
 * PINs the signed-in user owns, oldest claim first.
 *
 * Under the 015 policies this is authoritative - a PIN you haven't
 * claimed reads back empty from every other table.
 */
export async function ownedDevices(): Promise<string[]> {
  const { data, error } = await supabase
    .from("device_owners")
    .select("device_id")
    .order("claimed_at", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => row.device_id as string);
}

export type ClaimResult = "claimed" | "already-yours" | "taken";

/** Claim a PIN for the signed-in user. */
export async function claimDevice(pin: string): Promise<ClaimResult> {
  const { data: session } = await supabase.auth.getUser();
  const userId = session.user?.id;
  if (!userId) throw new Error("Not signed in");

  const { error } = await supabase
    .from("device_owners")
    .insert({ device_id: pin, user_id: userId });

  if (!error) return "claimed";
  if (error.code === "23505") {
    const mine = await ownedDevices();
    return mine.includes(pin) ? "already-yours" : "taken";
  }
  throw new Error(error.message);
}

/** Supabase's auth errors are terse; these are the ones users actually hit. */
function friendly(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("invalid login")) return "Wrong email or password.";
  if (m.includes("already registered") || m.includes("already been registered"))
    return "That email already has an account - sign in instead.";
  if (m.includes("password") && m.includes("least"))
    return `Password needs at least ${MIN_PASSWORD} characters.`;
  if (isRateLimit(m)) return "Too many attempts. Give it a minute.";
  // Only reachable if "Confirm email" is still on in the dashboard.
  if (m.includes("confirm")) return "Turn off “Confirm email” in Supabase → Authentication → Providers.";
  return message;
}

function isRateLimit(message: string): boolean {
  const m = message.toLowerCase();
  return m.includes("rate") || m.includes("too many") || m.includes("security purposes");
}
