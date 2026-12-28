/** A mistake in a C program, in plain words, with the line it's on. */
export class CError extends Error {
  readonly line: number;
  readonly kind: "compile" | "run";
  constructor(line: number, text: string, kind: "compile" | "run" = "compile") {
    super(text);
    this.line = line;
    this.kind = kind;
  }
}

export interface Tok {
  t: "id" | "num" | "str" | "chr" | "p" | "eof";
  /** The spelling; for a string or character, its decoded text. */
  v: string;
  line: number;
  /** Set on the first token of a line, for the preprocessor. */
  first?: boolean;
  /** Set when a space comes before it, which tells `#define A (x)` from `#define A(x)`. */
  gap?: boolean;
}

export const HEADERS = ["stdio.h", "stdlib.h", "string.h", "math.h", "ctype.h", "limits.h", "float.h", "stdbool.h", "stdint.h", "time.h", "stddef.h", "assert.h"];

const PUNCT = /^(?:<<=|>>=|\.\.\.|->|\+\+|--|<<|>>|<=|>=|==|!=|&&|\|\||[-+*/%&|^]=|[-+*/%&|^~!<>=?:;,.()[\]{}#])/;
const NUMBER = /^(?:0[xX][0-9a-fA-F]+|(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)[uUlLfF]*/;
const ESCAPES: Record<string, string> = { n: "\n", t: "\t", r: "\r", "0": "\0", "\\": "\\", "'": "'", '"': '"', a: "\x07", b: "\b", f: "\f", v: "\v", "?": "?" };

function scan(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  let line = 1;
  let first = true;
  let gap = false;
  const push = (t: Tok["t"], v: string) => {
    out.push({ t, v, line, first, gap });
    first = false;
    gap = false;
  };
  while (i < src.length) {
    const c = src[i];
    if (c === "\n") {
      line++;
      i++;
      first = true;
      continue;
    }
    if (c === "\\" && src[i + 1] === "\n") {
      line++;
      i += 2;
      continue;
    }
    if (/\s/.test(c)) {
      i++;
      gap = true;
      continue;
    }
    if (src.startsWith("//", i)) {
      while (i < src.length && src[i] !== "\n") i++;
      continue;
    }
    if (src.startsWith("/*", i)) {
      const end = src.indexOf("*/", i + 2);
      if (end < 0) throw new CError(line, "This comment is opened with /* and never closed with */");
      line += src.slice(i, end).split("\n").length - 1;
      i = end + 2;
      gap = true;
      continue;
    }
    const rest = src.slice(i, i + 80);
    const word = /^[A-Za-z_]\w*/.exec(src.slice(i, i + 200));
    if (word) {
      push("id", word[0]);
      i += word[0].length;
      continue;
    }
    const num = NUMBER.exec(rest);
    if (num) {
      if (/^[A-Za-z_]/.test(src[i + num[0].length] ?? "")) throw new CError(line, `A name can't start with a digit: ${rest.match(/^\w+/)?.[0]}`);
      push("num", num[0]);
      i += num[0].length;
      continue;
    }
    if (c === '"' || c === "'") {
      let text = "";
      let j = i + 1;
      for (;;) {
        const d = src[j];
        if (d === undefined || d === "\n") throw new CError(line, c === '"' ? 'This text is missing its closing "' : "This character is missing its closing '");
        if (d === c) break;
        if (d === "\\") {
          const hex = /^x([0-9a-fA-F]{1,2})/.exec(src.slice(j + 1, j + 4));
          const oct = /^[0-7]{1,3}/.exec(src.slice(j + 1, j + 4));
          const e = src[j + 1];
          if (hex) {
            text += String.fromCharCode(parseInt(hex[1], 16));
            j += 1 + hex[0].length;
          } else if (oct) {
            text += String.fromCharCode(parseInt(oct[0], 8));
            j += 1 + oct[0].length;
          } else if (e in ESCAPES) {
            text += ESCAPES[e];
            j += 2;
          } else throw new CError(line, `\\${e} isn't a character C knows`);
          continue;
        }
        text += d;
        j++;
      }
      if (c === "'" && text.length !== 1) throw new CError(line, text.length ? "Single quotes hold one character; use double quotes for text" : "There is no character between these quotes");
      push(c === '"' ? "str" : "chr", text);
      i = j + 1;
      continue;
    }
    const p = PUNCT.exec(rest);
    if (!p) throw new CError(line, /[\u2018\u2019\u201c\u201d]/.test(c) ? "These are curly quotes, copied from a document; type them again as plain quotes" : `C doesn't use the character ${c}`);
    push("p", p[0]);
    i += p[0].length;
  }
  return out;
}

interface Macro {
  params: string[] | null;
  body: Tok[];
}

/** Reads a program into tokens, with its #include and #define lines carried out. */
export function lex(src: string): { toks: Tok[]; headers: Set<string> } {
  const raw = scan(src);
  const headers = new Set<string>();
  const macros = new Map<string, Macro>();
  const out: Tok[] = [];

  const expand = (toks: Tok[], hidden: ReadonlySet<string>): Tok[] => {
    const res: Tok[] = [];
    for (let i = 0; i < toks.length; i++) {
      const tok = toks[i];
      const m = tok.t === "id" && !hidden.has(tok.v) ? macros.get(tok.v) : undefined;
      if (!m) {
        res.push(tok);
        continue;
      }
      let body = m.body;
      if (m.params) {
        if (toks[i + 1]?.v !== "(" || toks[i + 1].t !== "p") {
          res.push(tok);
          continue;
        }
        const args: Tok[][] = [[]];
        let depth = 0;
        let j = i + 2;
        for (; ; j++) {
          const a = toks[j];
          if (!a) throw new CError(tok.line, `${tok.v}( is missing its closing )`);
          if (a.t === "p" && a.v === ")" && depth === 0) break;
          if (a.t === "p" && a.v === "," && depth === 0) {
            args.push([]);
            continue;
          }
          if (a.t === "p" && a.v === "(") depth++;
          if (a.t === "p" && a.v === ")") depth--;
          args[args.length - 1].push(a);
        }
        const params = m.params;
        if (args.length !== params.length && !(params.length === 0 && args[0].length === 0)) throw new CError(tok.line, `${tok.v} takes ${params.length} values, and this gives ${args.length}`);
        const full = args.map((a) => expand(a, hidden));
        body = m.body.flatMap((b) => (b.t === "id" && params.includes(b.v) ? full[params.indexOf(b.v)] : [b]));
        i = j;
      }
      res.push(...expand(body.map((b) => ({ ...b, line: tok.line, first: false })), new Set([...hidden, tok.v])));
    }
    return res;
  };

  let pending: Tok[] = [];
  const flush = () => {
    out.push(...expand(pending, new Set()));
    pending = [];
  };
  for (let i = 0; i < raw.length; i++) {
    const tok = raw[i];
    if (!(tok.first && tok.t === "p" && tok.v === "#")) {
      pending.push(tok);
      continue;
    }
    flush();
    const row: Tok[] = [];
    while (raw[i + 1] && !raw[i + 1].first) row.push(raw[++i]);
    const [what, ...rest] = row;
    if (what?.v === "include") {
      const name = rest[0]?.t === "str" ? rest[0].v : rest.slice(1, -1).map((r) => r.v).join("");
      if (rest[0]?.t !== "str" && (rest[0]?.v !== "<" || rest[rest.length - 1]?.v !== ">")) throw new CError(tok.line, "Write it as #include <stdio.h>");
      if (!HEADERS.includes(name)) throw new CError(tok.line, name === "conio.h" ? "conio.h is only in old Turbo C. Remove it, with clrscr() and getch()" : `There is no ${name} here`);
      headers.add(name);
    } else if (what?.v === "define") {
      const [name, ...after] = rest;
      if (name?.t !== "id") throw new CError(tok.line, "#define needs a name");
      if (after[0]?.v === "(" && !after[0].gap) {
        const close = after.findIndex((a) => a.v === ")");
        macros.set(name.v, { params: after.slice(1, close).filter((a) => a.t === "id").map((a) => a.v), body: after.slice(close + 1) });
      } else {
        if (after[after.length - 1]?.v === ";") throw new CError(tok.line, "#define lines don't end with ;");
        macros.set(name.v, { params: null, body: after });
      }
    } else if (what?.v === "undef") macros.delete(rest[0]?.v);
    else if (what && what.v !== "pragma") throw new CError(tok.line, `#${what.v} isn't supported here`);
  }
  flush();
  out.push({ t: "eof", v: "the end of the program", line: raw[raw.length - 1]?.line ?? 1 });
  return { toks: out, headers };
}
