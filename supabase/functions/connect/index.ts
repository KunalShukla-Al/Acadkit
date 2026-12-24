// Supabase Edge Function: connect (handler.ts), the assistant connector.
//
// It checks its own key, so verify_jwt is off for it in supabase/config.toml.
import { createClient } from "npm:@supabase/supabase-js@2";
import { handle, type Use } from "./handler.ts";
import { supabaseReader } from "./reader.ts";

/** Requests per key per minute. An MCP client makes three before its first question. */
const LIMIT_PER_MINUTE = 60;

const url = Deno.env.get("SUPABASE_URL")!;
const sb = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const model = new Supabase.ai.Session("gte-small");

/** Looks up, checks and counts the key in one call (migration 052). */
async function use(key: string): Promise<Use | null> {
  const { data, error } = await sb.rpc("feed_use", { p_token: key, p_limit: LIMIT_PER_MINUTE });
  if (error) throw new Error(`feed_use: ${error.message}`);
  const row = (data as { device_id: string; allowed: boolean }[] | null)?.[0];
  if (!row) return null;
  return { pin: row.device_id, allowed: row.allowed };
}

/** Let run on after the answer has gone: a cold start's load then finishes, and the next search has the model. */
function embed(text: string): Promise<number[]> {
  const vector = model.run(text, { mean_pool: true, normalize: true }).then((out) => Array.from(out as ArrayLike<number>));
  EdgeRuntime.waitUntil(vector.catch(() => {}));
  return vector;
}

Deno.serve((req) =>
  handle(req, {
    use,
    reader: (pin) => supabaseReader(sb, pin, embed),
    now: () => new Date(),
    base: `${url}/functions/v1/connect`,
  }).catch((err) => {
    console.error(err);
    return new Response(JSON.stringify({ error: "something went wrong" }), { status: 500, headers: { "Content-Type": "application/json" } });
  })
);
