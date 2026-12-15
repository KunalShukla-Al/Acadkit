import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, inlineScriptHashes, withPolicy } from "./csp";

const sha = (s: string) => createHash("sha256").update(s, "utf8").digest("base64");

describe("the content security policy", () => {
  it("hashes inline scripts and skips ones with a src", () => {
    const html = `<head><script>a()</script><script type="module" src="/x.js"></script></head><body><script>\n b()\n</script></body>`;
    expect(inlineScriptHashes(html)).toEqual([sha("a()"), sha("\n b()\n")]);
    expect(inlineScriptHashes("<script>c()</script >")).toEqual([sha("c()")]);
    expect(inlineScriptHashes("<script>d()</script\t\n bar>")).toEqual([sha("d()")]);
  });

  it("lets scripts run only from the app or as those exact inline scripts", () => {
    const policy = contentSecurityPolicy({ scriptHashes: ["abc="] });
    expect(policy).toContain("script-src 'self' 'wasm-unsafe-eval' 'sha256-abc='");
    expect(policy).not.toContain("'unsafe-eval'");
    expect(policy).not.toMatch(/script-src[^;]*'unsafe-inline'/);
    expect(policy).toContain("object-src 'none'");
    expect(policy).toContain("base-uri 'self'");
  });

  it("connects only to itself and the project's Supabase, by https and wss", () => {
    const policy = contentSecurityPolicy({ scriptHashes: [], supabaseUrl: "https://abc.supabase.co/" });
    expect(policy).toContain("connect-src 'self' blob: https://abc.supabase.co wss://abc.supabase.co;");
    expect(contentSecurityPolicy({ scriptHashes: [] })).toContain("connect-src 'self' blob:;");
  });

  it("allows hot reload's websocket in dev only", () => {
    expect(contentSecurityPolicy({ scriptHashes: [], dev: true })).toContain("connect-src 'self' blob: ws:");
    expect(contentSecurityPolicy({ scriptHashes: [], dev: false })).not.toContain("ws:");
  });

  it("goes first in <head>, ahead of the scripts it governs", () => {
    const out = withPolicy("<html><head><script>x()</script></head></html>", { supabaseUrl: "http://127.0.0.1:54321" });
    expect(out.indexOf("Content-Security-Policy")).toBeLessThan(out.indexOf("<script>"));
    expect(out).toContain(`'sha256-${sha("x()")}'`);
    expect(out).toContain("connect-src 'self' blob: http://127.0.0.1:54321 ws://127.0.0.1:54321");
  });
});
