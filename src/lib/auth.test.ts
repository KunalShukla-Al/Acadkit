import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** The auth layer is where every bug in this migration came from: PINs that read empty because they were never claimed, a device stranded on a stale PIN, a sign-out that left the previous account's data behind. */

const insert = vi.fn();
const select = vi.fn();
const getUser = vi.fn();
const resetPasswordForEmail = vi.fn();
const getSession = vi.fn();
const signOut = vi.fn();
const refreshSession = vi.fn();
const verifyOtp = vi.fn();
const updateUser = vi.fn();

vi.mock("@/lib/supabase", () => ({
  supabase: {
    auth: {
      getUser: () => getUser(),
      signUp: vi.fn(),
      signInWithPassword: vi.fn(),
      signOut: (...a: unknown[]) => signOut(...a),
      resetPasswordForEmail: (...a: unknown[]) => resetPasswordForEmail(...a),
      getSession: () => getSession(),
      refreshSession: (...a: unknown[]) => refreshSession(...a),
      verifyOtp: (...a: unknown[]) => verifyOtp(...a),
      updateUser: (...a: unknown[]) => updateUser(...a),
    },
    from: (table: string) => ({
      insert: (row: unknown) => insert(table, row),
      select: () => ({
        order: () => select(table),
      }),
    }),
  },
}));

const { claimDevice, ownedDevices, requestPasswordReset, completeRecovery, setNewPassword } = await import("@/lib/auth");
const { AuthApiError, AuthRetryableFetchError } = await import("@supabase/supabase-js");

const USER = "11111111-1111-4111-8111-111111111111";

beforeEach(() => {
  insert.mockReset();
  select.mockReset();
  getUser.mockReset();
  getUser.mockResolvedValue({ data: { user: { id: USER } } });
});

describe("claimDevice", () => {
  it("claims a free PIN for the signed-in user", async () => {
    insert.mockResolvedValue({ error: null });
    await expect(claimDevice("0404")).resolves.toBe("claimed");
    expect(insert).toHaveBeenCalledWith("device_owners", {
      device_id: "0404",
      user_id: USER,
    });
  });

  it("reports already-yours when the duplicate is your own claim", async () => {
    // 23505 is the unique violation the primary key raises.
    insert.mockResolvedValue({ error: { code: "23505" } });
    select.mockResolvedValue({ data: [{ device_id: "0404" }], error: null });
    await expect(claimDevice("0404")).resolves.toBe("already-yours");
  });

  it("reports taken when the duplicate belongs to someone else", async () => {
    insert.mockResolvedValue({ error: { code: "23505" } });
    // The row exists, but not in *our* list - RLS hides other people's.
    select.mockResolvedValue({ data: [{ device_id: "9999" }], error: null });
    await expect(claimDevice("0404")).resolves.toBe("taken");
  });

  it("never silently swallows an unexpected database error", async () => {
    insert.mockResolvedValue({ error: { code: "42501", message: "denied" } });
    await expect(claimDevice("0404")).rejects.toThrow("denied");
  });

  it("refuses to claim when there is no session", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(claimDevice("0404")).rejects.toThrow(/not signed in/i);
    expect(insert).not.toHaveBeenCalled();
  });
});

describe("ownedDevices", () => {
  it("returns the claimed PINs in order", async () => {
    select.mockResolvedValue({
      data: [{ device_id: "0404" }, { device_id: "1234" }],
      error: null,
    });
    await expect(ownedDevices()).resolves.toEqual(["0404", "1234"]);
  });

  it("is empty rather than null when nothing is claimed", async () => {
    select.mockResolvedValue({ data: null, error: null });
    await expect(ownedDevices()).resolves.toEqual([]);
  });

  it("surfaces an error instead of pretending you own nothing", async () => {
    // Silently returning [] here would look identical to "no claims",
    // and useAutoDevice would strand the device on onboarding.
    select.mockResolvedValue({ data: null, error: { message: "network down" } });
    await expect(ownedDevices()).rejects.toThrow("network down");
  });
});

describe("requestPasswordReset", () => {
  beforeEach(() => {
    resetPasswordForEmail.mockReset();
    // Tests run under Node: the redirect needs the page's origin.
    vi.stubGlobal("window", { location: { origin: "https://acadkit.test" } });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("sends the link back to /recover on this origin", async () => {
    resetPasswordForEmail.mockResolvedValue({ error: null });
    await requestPasswordReset("  You@Example.com ");
    expect(resetPasswordForEmail).toHaveBeenCalledWith("you@example.com", { redirectTo: "https://acadkit.test/recover" });
  });

  it("answers the same for an address with no account", async () => {
    resetPasswordForEmail.mockResolvedValue({ error: new AuthApiError("User not found", 400, "user_not_found") });
    await expect(requestPasswordReset("nobody@example.com")).resolves.toBeUndefined();
  });

  it("does say when it is rate-limited or offline", async () => {
    resetPasswordForEmail.mockResolvedValueOnce({ error: new AuthApiError("For security purposes, you can only request this after 42 seconds.", 429, "over_email_send_rate_limit") });
    await expect(requestPasswordReset("you@example.com")).rejects.toThrow("Too many attempts");
    resetPasswordForEmail.mockResolvedValueOnce({ error: new AuthRetryableFetchError("Failed to fetch", 0) });
    await expect(requestPasswordReset("you@example.com")).rejects.toThrow("Couldn't reach AcadKit");
  });
});

describe("completeRecovery", () => {
  beforeEach(() => {
    for (const f of [getSession, signOut, refreshSession, verifyOtp]) f.mockReset();
    getSession.mockResolvedValue({ data: { session: null } });
    refreshSession.mockResolvedValue({ error: null });
    verifyOtp.mockResolvedValue({ error: null });
  });

  it("opens a session from the link's refresh token", async () => {
    await completeRecovery({ kind: "session", refreshToken: "r1" });
    expect(refreshSession).toHaveBeenCalledWith({ refresh_token: "r1" });
    expect(signOut).not.toHaveBeenCalled();
  });

  it("verifies a token hash", async () => {
    await completeRecovery({ kind: "token-hash", tokenHash: "h1" });
    expect(verifyOtp).toHaveBeenCalledWith({ token_hash: "h1", type: "recovery" });
  });

  it("signs out whoever was signed in here first, so their data is cleared", async () => {
    getSession.mockResolvedValue({ data: { session: { user: { id: USER } } } });
    await completeRecovery({ kind: "session", refreshToken: "r1" });
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(signOut.mock.invocationCallOrder[0]).toBeLessThan(refreshSession.mock.invocationCallOrder[0]);
  });

  it("calls a rejected token an expired or used link", async () => {
    refreshSession.mockResolvedValue({ error: new AuthApiError("Invalid Refresh Token: Already Used", 400, "refresh_token_already_used") });
    await expect(completeRecovery({ kind: "session", refreshToken: "r1" })).rejects.toThrow("expired or was already used");
  });
});

describe("setNewPassword", () => {
  beforeEach(() => updateUser.mockReset());

  it("updates the signed-in account's password", async () => {
    updateUser.mockResolvedValue({ error: null });
    await setNewPassword("a-new-password");
    expect(updateUser).toHaveBeenCalledWith({ password: "a-new-password" });
  });

  it("explains a reused password", async () => {
    updateUser.mockResolvedValue({ error: new AuthApiError("New password should be different from the old password.", 422, "same_password") });
    await expect(setNewPassword("same-old")).rejects.toThrow("haven't used here before");
  });
});
