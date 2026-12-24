/** The connector's tools: what each is called, what it takes and what it reads. Every one only reads. */
import { readArgs, type Args, type Params } from "./args.ts";
import { collegeTools } from "./college.ts";
import { planTools } from "./plan.ts";
import type { Reader } from "./reader.ts";
import { studyTools } from "./study.ts";

export interface Context {
  reader: Reader;
  /** Today in India, "YYYY-MM-DD". */
  day: string;
  /** The time there, "HH:MM". */
  time: string;
}

export interface Tool {
  name: string;
  title: string;
  description: string;
  params: Params;
  run(args: Args, context: Context): Promise<unknown>;
}

export const tools: Tool[] = [...collegeTools, ...planTools, ...studyTools];

export function call(tool: Tool, raw: unknown, context: Context): Promise<unknown> {
  return tool.run(readArgs(tool.params, raw), context);
}
