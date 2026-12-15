/**
 * Turn two-step sign-in off for an account whose authenticator is lost:
 * `npm run mfa:reset -- you@example.com`.
 *
 * It removes the account's authenticators, so the password alone signs in
 * again and Settings can set up a new one. Only this Mac can do it: it takes
 * the service key in .env.local (VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY).
 */
import { createClient } from "@supabase/supabase-js";

const email = process.argv[2]?.trim().toLowerCase();
const url = process.env.VITE_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Add VITE_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to .env.local, then run this again.");
  process.exit(1);
}
if (!email?.includes("@")) {
  console.error("Usage: npm run mfa:reset -- you@example.com");
  process.exit(1);
}

const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

async function findUser() {
  for (let page = 1; ; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`Couldn't list accounts: ${error.message}`);
    const user = data.users.find((u) => u.email?.toLowerCase() === email);
    if (user || data.users.length < 200) return user;
  }
}

const user = await findUser();
if (!user) {
  console.error(`No account uses ${email}.`);
  process.exit(1);
}
const { data, error } = await supabase.auth.admin.mfa.listFactors({ userId: user.id });
if (error) {
  console.error(`Couldn't read the account's authenticators: ${error.message}`);
  process.exit(1);
}
if (!data.factors.length) {
  console.log(`${email} has no authenticator: the password alone signs in.`);
  process.exit(0);
}
for (const f of data.factors) {
  const { error: e } = await supabase.auth.admin.mfa.deleteFactor({ userId: user.id, id: f.id });
  if (e) {
    console.error(`Couldn't remove an authenticator: ${e.message}`);
    process.exit(1);
  }
}
console.log(`Two-step sign-in is off for ${email}. Sign in with the password, then set it up again in Settings.`);
