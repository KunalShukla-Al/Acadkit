/**
 * Bundles packages/core/src/money.ts, with the little it imports (party.ts, dates.ts), into the
 * push function's copy: functions deploy only what sits under supabase/functions. A test checks
 * the copy is current.
 */
import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const OUT = resolve(root, "supabase/functions/send-reminders/money-core.generated.js");

export async function bundle() {
  const [result] = [await build({
    configFile: false,
    logLevel: "silent",
    root,
    build: {
      write: false,
      minify: false,
      lib: { entry: resolve(root, "packages/core/src/money.ts"), formats: ["es"], fileName: "money" },
    },
  })].flat();
  return `// GENERATED FILE - DO NOT EDIT.\n// Written by scripts/gen-edge-money.mjs from packages/core/src/money.ts.\n\n${result.output[0].code}`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(OUT, await bundle());
  console.log(`Wrote ${OUT.replace(root + "/", "")}`);
}
