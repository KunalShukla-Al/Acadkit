/**
 * What a tool takes, declared once: the schema an assistant reads, and the
 * check both ways in share (an MCP call's JSON, a web address's query string).
 */

export interface Param {
  type: "string" | "integer" | "date";
  description: string;
  required?: boolean;
  enum?: readonly string[];
  min?: number;
  max?: number;
}

export type Params = Record<string, Param>;
export type Args = Record<string, string | number | undefined>;

/** A refusal the assistant can act on: its message is shown as it is. */
export class ToolError extends Error {}

/** The longest text argument: a question or a file's path. */
const MAX_TEXT = 500;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function property(p: Param): Record<string, unknown> {
  if (p.type === "integer") return { type: "integer", description: p.description, ...(p.min === undefined ? {} : { minimum: p.min }), ...(p.max === undefined ? {} : { maximum: p.max }) };
  if (p.type === "date") return { type: "string", format: "date", description: p.description };
  return { type: "string", description: p.description, maxLength: MAX_TEXT, ...(p.enum ? { enum: p.enum } : {}) };
}

/** The parameters as JSON Schema. */
export function jsonSchema(params: Params): Record<string, unknown> {
  const required = Object.keys(params).filter((k) => params[k].required);
  return {
    type: "object",
    properties: Object.fromEntries(Object.entries(params).map(([k, p]) => [k, property(p)])),
    ...(required.length ? { required } : {}),
  };
}

/** The arguments, checked: numbers may come as text, and one the tool doesn't take is ignored. */
export function readArgs(params: Params, raw: unknown): Args {
  const given = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const out: Args = {};
  for (const [name, p] of Object.entries(params)) {
    const v = given[name];
    if (v === undefined || v === null || v === "") {
      if (p.required) throw new ToolError(`"${name}" is needed: ${p.description}`);
      continue;
    }
    if (p.type === "integer") {
      const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
      if (!Number.isInteger(n)) throw new ToolError(`"${name}" must be a whole number`);
      out[name] = Math.min(Math.max(n, p.min ?? n), p.max ?? Infinity);
      continue;
    }
    if (typeof v !== "string") throw new ToolError(`"${name}" must be text`);
    const text = v.trim().slice(0, MAX_TEXT);
    if (p.type === "date" && !(DAY.test(text) && new Date(`${text}T00:00:00Z`).toJSON()?.startsWith(text))) {
      throw new ToolError(`"${name}" must be a date like 2027-01-25`);
    }
    if (p.enum && !p.enum.includes(text)) throw new ToolError(`"${name}" must be one of: ${p.enum.join(", ")}`);
    out[name] = text;
  }
  return out;
}
