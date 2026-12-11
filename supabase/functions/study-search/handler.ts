// study-search's request flow, apart from Deno and the model, so tests can drive it.

import { isRefusal, readSearchRequest } from "./request.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

export interface Caller {
  /** Whether the signed-in account owns the PIN. */
  owns: (pin: string) => Promise<boolean>;
  /** The nearest passages, within `keys` when given, as the caller (RLS applies). */
  nearest: (pin: string, vector: number[], limit: number, keys?: string[]) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>;
}

export interface SearchDeps {
  embed: (text: string) => Promise<number[]>;
  /** The database, acting as whoever `authorization` names. */
  asCaller: (authorization: string) => Caller;
}

/**
 * Answers one search. Everything that refuses a request (a missing token, a body too big or
 * malformed, a PIN that isn't the caller's) runs before the embedding, the one costly step.
 */
export async function handleSearch(req: Request, { embed, asCaller }: SearchDeps): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const auth = req.headers.get("Authorization");
  if (!auth?.startsWith("Bearer ")) return json({ error: "sign in first" }, 401);

  const request = await readSearchRequest(req);
  if (isRefusal(request)) return json({ error: request.error }, request.status);
  const { query, pin, limit, keys } = request;

  const caller = asCaller(auth);
  if (!(await caller.owns(pin))) return json({ error: "not your PIN" }, 403);

  const passages = await caller.nearest(pin, await embed(query), limit, keys);
  if (passages.error) return json({ error: "search failed" }, 500);
  return json({ results: passages.data ?? [] });
}
