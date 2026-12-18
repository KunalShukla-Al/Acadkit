import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeReader } from "./fake.ts";
import { handle, type Deps, type Use } from "./handler.ts";

const KEY = "a".repeat(48);
const BASE = "https://x.supabase.co/functions/v1/connect";

/** The connector with one account behind KEY, at 00:30 IST on Wednesday 7 Oct 2026 (the 6th in UTC). */
function connector(over: Partial<Use> = {}, reader = fakeReader()) {
  const asked: string[] = [];
  const pins: string[] = [];
  const deps: Deps = {
    use: async (key) => (asked.push(key), key === KEY ? { pin: "1234", allowed: true, money: false, ...over } : null),
    reader: (pin) => (pins.push(pin), reader),
    now: () => new Date("2026-10-06T19:00:00Z"),
    base: BASE,
  };
  const send = (path: string, init?: RequestInit) => handle(new Request(`${BASE}${path}`, init), deps);
  const get = (path: string, key = KEY) => send(path, { headers: { Authorization: `Bearer ${key}` } });
  return { asked, pins, send, get, deps };
}

/** An assistant connected over MCP, as the official client does it. */
async function assistant(c = connector(), options?: ConstructorParameters<typeof Client>[1]) {
  const client = new Client({ name: "test", version: "1" }, options);
  await client.connect(new StreamableHTTPClientTransport(new URL(BASE), { requestInit: { headers: { Authorization: `Bearer ${KEY}` } }, fetch: (url, init) => handle(new Request(url, init), c.deps) }));
  return client;
}

const text = (r: unknown) => (r as { content: { text: string }[] }).content[0].text;

afterEach(() => vi.restoreAllMocks());

describe("the key", () => {
  it("refuses a missing, malformed or unknown key alike, without looking up a malformed one", async () => {
    const c = connector();
    for (const key of ["", "short", "b".repeat(48)]) {
      const res = await c.get("/today", key);
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: "unknown key" });
    }
    expect(c.asked).toEqual(["b".repeat(48)]);
    expect(c.pins).toEqual([]);
  });

  it("isn't taken from the address", async () => {
    expect((await connector().send(`/today?key=${KEY}&token=${KEY}`)).status).toBe(401);
  });

  it("is taken from X-Api-Key too", async () => {
    expect((await connector().send("/today", { headers: { "X-Api-Key": KEY } })).status).toBe(200);
  });

  it("guards MCP as well", async () => {
    const res = await connector().send("", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    expect(res.status).toBe(401);
  });

  it("over its limit, waits a minute and reads nothing", async () => {
    const c = connector({ allowed: false });
    const res = await c.get("/today");
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("60");
    expect(c.pins).toEqual([]);
  });
});

describe("over plain web addresses", () => {
  it("answers on India's date, and is never cached", async () => {
    const c = connector();
    const res = await c.get("/today");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toMatchObject({ date: "2026-10-07", time_now: "00:30", dayOrder: 3 });
    expect(c.pins).toEqual(["1234"]);
  });

  it("takes arguments from the address, and explains one it can't use", async () => {
    expect((await (await connector().get("/past_questions?subject=OS&limit=1")).json()).questions).toHaveLength(1);
    const res = await connector().get("/past_questions");
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/"subject" is needed/);
  });

  it("keeps the database's own words to the log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await connector({}, fakeReader({ broken: "subjects" })).get("/attendance");
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain("secret detail");
    expect(log).toHaveBeenCalled();
  });

  it("only reads: every writing method is refused", async () => {
    for (const method of ["PUT", "PATCH", "DELETE"]) expect((await connector().send("/today", { method, headers: { Authorization: `Bearer ${KEY}` } })).status).toBe(405);
    expect((await connector().send("/today", { method: "POST", headers: { Authorization: `Bearer ${KEY}` } })).status).toBe(405);
  });

  it("describes itself without a key, and every address it names answers", async () => {
    const spec = await (await connector().send("/openapi.json")).json();
    expect(spec.servers).toEqual([{ url: BASE }]);
    expect(JSON.stringify(spec)).not.toContain("1234");
    for (const path of Object.keys(spec.paths)) {
      const needs = spec.paths[path].get.parameters.filter((p: { required: boolean }) => p.required).map((p: { name: string }) => p.name);
      const values: Record<string, string> = { subject: "OS", query: "scheduling", path: "unit_1/scheduling" };
      const res = await connector({ money: true }).get(`${path}?${new URLSearchParams(needs.map((n: string) => [n, values[n]]))}`);
      expect([path, res.status]).toEqual([path, 200]);
    }
  });
});

describe("over MCP", () => {
  it("connects with the official client, lists the tools as read-only, and answers one", async () => {
    const client = await assistant();
    expect(client.getInstructions()).toContain("Every tool only reads");
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toContain("attendance");
    expect(tools.every((t) => t.annotations?.readOnlyHint)).toBe(true);
    expect(tools.find((t) => t.name === "search_notes")!.inputSchema).toMatchObject({ type: "object", required: ["query"], properties: { query: { type: "string" } } });
    const answer = await client.callTool({ name: "attendance", arguments: { subject: "OS" } });
    expect(JSON.parse(text(answer)).subjects).toMatchObject([{ short: "OS", percentage: 80 }]);
  });

  it("gives a refusal as the tool's answer, so the assistant can put it right", async () => {
    const answer = await (await assistant()).callTool({ name: "past_questions", arguments: { subject: "Physics" } });
    expect(answer.isError).toBe(true);
    expect(text(answer)).toMatch(/There are OS \(Operating Systems\)/);
  });

  it("speaks the 2026 protocol to a client that asks for it", async () => {
    const client = await assistant(connector(), { versionNegotiation: { mode: { pin: "2026-07-28" } } });
    expect(client.getNegotiatedProtocolVersion()).toBe("2026-07-28");
    expect(JSON.parse(text(await client.callTool({ name: "today", arguments: {} })))).toMatchObject({ date: "2026-10-07" });
  });

  it("speaks the 2025 protocol to an older client", async () => {
    const res = await connector().send("", {
      method: "POST",
      headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "old", version: "1" } } }),
    });
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain('"protocolVersion":"2025-06-18"');
    expect(body).toContain("AcadKit");
  });
});

describe("Money", () => {
  it("is out of sight and out of reach while its switch is off", async () => {
    const { tools } = await (await assistant()).listTools();
    expect(tools.map((t) => t.name)).not.toContain("money");
    expect((await connector().get("/money")).status).toBe(404);
  });

  it("answers once it's on", async () => {
    const c = connector({ money: true });
    expect((await (await assistant(c)).listTools()).tools.map((t) => t.name)).toContain("money");
    expect(await (await c.get("/money")).json()).toMatchObject({ spent: "₹250" });
  });
});
