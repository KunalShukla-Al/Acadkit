/**
 * The page's Content-Security-Policy, written into index.html by the build
 * (vite.config.ts, contentSecurityPolicy). Scripts run only from AcadKit's
 * own origin or as the inline scripts index.html ships, each pinned by its
 * hash, and the page talks only to itself and Supabase. Framing is refused
 * by a header (vercel.json), since a <meta> policy can't say frame-ancestors.
 */

import { createHash } from "node:crypto";

export interface PolicyInput {
  /** sha256 hashes of index.html's inline scripts, base64. */
  scriptHashes: string[];
  /** VITE_SUPABASE_URL; without it the page may only reach its own origin. */
  supabaseUrl?: string;
  /** Vite's dev server: hot reload talks over a websocket of its own. */
  dev?: boolean;
}

export function contentSecurityPolicy({ scriptHashes, supabaseUrl, dev = false }: PolicyInput): string {
  const supabase = supabaseUrl ? new URL(supabaseUrl).origin : null;
  const realtime = supabase?.replace(/^http/, "ws");
  const directives: [string, ...string[]][] = [
    ["default-src", "'self'"],
    // pdf.js decodes scans in WebAssembly, and the coding gym's SQL and Python run in it.
    ["script-src", "'self'", "'wasm-unsafe-eval'", ...scriptHashes.map((h) => `'sha256-${h}'`)],
    // Note pages and Word files bring their own <style> blocks.
    ["style-src", "'self'", "'unsafe-inline'"],
    ["img-src", "'self'", "data:", "blob:"],
    ["font-src", "'self'", "data:", "blob:"],
    ["media-src", "'self'", "blob:"],
    // blob: for files already in memory, read back by fetch.
    ["connect-src", "'self'", "blob:", ...[supabase, realtime].filter((o): o is string => o != null), ...(dev ? ["ws:"] : [])],
    ["worker-src", "'self'", "blob:"],
    ["frame-src", "'self'"],
    ["manifest-src", "'self'"],
    ["object-src", "'none'"],
    ["base-uri", "'self'"],
    ["form-action", "'self'"],
  ];
  return directives.map((d) => d.join(" ")).join("; ");
}

/** The sha256 of every inline <script> in a page, as script-src wants them. */
export function inlineScriptHashes(html: string): string[] {
  const hashes: string[] = [];
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\b[^>]*>/gi)) {
    if (/\bsrc\s*=/i.test(m[1])) continue;
    hashes.push(createHash("sha256").update(m[2], "utf8").digest("base64"));
  }
  return hashes;
}

/** The page with its policy as the first thing in <head>, ahead of every script it governs. */
export function withPolicy(html: string, input: Omit<PolicyInput, "scriptHashes">): string {
  const policy = contentSecurityPolicy({ ...input, scriptHashes: inlineScriptHashes(html) });
  return html.replace(/<head>/i, `<head>\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`);
}
