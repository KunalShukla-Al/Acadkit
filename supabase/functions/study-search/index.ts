// Supabase Edge Function: study-search
//
// Embeds a search query with gte-small and returns the nearest passages
// (match_study_chunks, migration 030), or the nearest within the files in
// scope (match_study_chunks_in, 073). Queries only: the Mac's sync embeds
// passages itself (scripts/embedder), so this function's CPU budget goes to
// searches. The flow and its refusals are in handler.ts.
import { createClient } from "npm:@supabase/supabase-js@2";
import { handleSearch } from "./handler.ts";
import { ownsPin } from "./request.ts";

const session = new Supabase.ai.Session("gte-small");

Deno.serve((req) =>
  handleSearch(req, {
    embed: async (text) => {
      const out = await session.run(text, { mean_pool: true, normalize: true });
      return Array.from(out as ArrayLike<number>);
    },
    asCaller: (authorization) => {
      const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
        global: { headers: { Authorization: authorization } },
        auth: { persistSession: false },
      });
      return {
        owns: (pin) => ownsPin((p: string) => sb.from("device_owners").select("device_id").eq("device_id", p).limit(1), pin),
        nearest: (pin, vector, limit, keys) =>
          keys
            ? sb.rpc("match_study_chunks_in", { p_device: pin, query_embedding: vector, p_keys: keys, match_count: limit })
            : sb.rpc("match_study_chunks", { p_device: pin, query_embedding: vector, match_count: limit }),
      };
    },
  })
);
