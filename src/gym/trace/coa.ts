import { bin, bits, choose, fix, num, range, set, signed, sum, word, yes, type Drill, type Row } from "./kit";

const bitsOf = (v: number, n: number) => [...bin(v, n)].map(Number).reverse();

/** Cycles in which each instruction finishes a stage, with no forwarding: ID waits for the write back it needs. */
export function pipeline(needs: number[][]): number[][] {
  const at: number[][] = [];
  for (const [i, from] of needs.entries()) {
    const start = i ? at[i - 1][1] : 1;
    const read = Math.max(start + 1, i ? at[i - 1][1] + 1 : 0, ...from.map((j) => at[j][4]));
    at.push([start, read, read + 1, read + 2, read + 3]);
  }
  return at;
}

export const COA: Drill[] = [
  {
    id: "coa-codes",
    unit: 1,
    title: "One number in every code",
    papers: 8,
    rule: "BCD writes each decimal digit in four bits, and excess-3 does the same after adding 3 to each. For Gray code keep the first bit of the binary, then XOR each bit with the one before it.",
    make(d) {
      const v = d.int(40, 250);
      const digits = [...String(v)].map(Number);
      const b = v.toString(2);
      return {
        ask: `Write ${v} in each form.`,
        grids: [
          {
            head: ["", ""],
            rows: [
              { name: "Binary", cells: [bits(b)] },
              { name: "Octal", cells: [bits(v.toString(8))], why: "Three bits at a time from the right." },
              { name: "Hexadecimal", cells: [bits(v.toString(16).toUpperCase())], why: "Four bits at a time from the right." },
              { name: "BCD", cells: [bits(digits.map((x) => bin(x, 4)).join(" "))] },
              { name: "Excess-3", cells: [bits(digits.map((x) => bin(x + 3, 4)).join(" "))] },
              { name: "Gray code", cells: [bits((v ^ (v >> 1)).toString(2))], why: `From the binary ${b}.` },
            ],
          },
        ],
      };
    },
  },
  {
    id: "coa-bcd",
    unit: 1,
    title: "BCD addition",
    papers: 7,
    rule: "Add the digits as 4-bit binary, from the right. When the sum is more than 9, add 6 (0110): the last four bits are the digit, and 1 is carried.",
    make(d) {
      const [a, b] = d.until(() => {
        const [a, b] = [d.int(135, 899), d.int(135, 899)];
        return range(0, 2).filter((i) => (Math.floor(a / 10 ** i) % 10) + (Math.floor(b / 10 ** i) % 10) > 9).length >= 2 && [a, b];
      });
      let carry = 0;
      const rows = range(0, 2).map((i): Row => {
        const [x, y] = [Math.floor(a / 10 ** i) % 10, Math.floor(b / 10 ** i) % 10];
        const s = x + y + carry;
        const was = carry;
        carry = s > 9 ? 1 : 0;
        return { name: ["Ones", "Tens", "Hundreds"][i], cells: [bin(x, 4), bin(y, 4), bits(bin(s, 5)), yes(s > 9), bits(bin(s % 10, 4)), num(carry)], why: `${x} + ${y}${was ? " + 1" : ""} = ${s}.` };
      });
      for (const r of rows) (r.cells[2] as { or: string[] }).or = [String((r.cells[2] as { want: string }).want).replace(/^0/, "")];
      return { ask: `Add ${a} and ${b} in BCD.`, grids: [{ head: ["", "First", "Second", "Sum with carry in", "Add 6", "Digit", "Carry out"], rows }, { rows: [{ name: "Answer in decimal", cells: [num(a + b)] }] }] };
    },
  },
  {
    id: "coa-twos",
    unit: 1,
    title: "Two's complement subtraction",
    papers: 6,
    rule: "To subtract, add the two's complement. Drop the carry out. There is an overflow when two numbers of one sign give a sum of the other sign.",
    make(d) {
      const [a, b] = d.until(() => {
        const [a, b] = [d.int(-30, 30), d.int(-30, 30)];
        return b !== 0 && a !== 0 && (Math.abs(a - b) > 31 ? d.next() < 0.8 : d.next() < 0.3) && [a, b];
      });
      const r = signed(bin((((a - b) % 64) + 64) % 64, 6));
      return {
        ask: `Work out ${a} − ${b < 0 ? `(${b})` : b} in 6-bit two's complement.`,
        grids: [{ head: ["", "Bits"], rows: [{ name: String(a), cells: [bits(bin(a, 6))] }, { name: String(b), cells: [bits(bin(b, 6))] }, { name: `Two's complement of ${b}`, cells: [bits(bin(-b, 6))], why: "Turn every bit over and add 1." }, { name: "Sum, six bits", cells: [bits(bin(r, 6))] }] }, { rows: [{ name: "Those bits as a signed number", cells: [num(r)] }, { name: "Overflow", cells: [yes(r !== a - b)], why: r === a - b ? undefined : `${a - b} doesn't fit: six bits hold −32 to 31.` }] }],
      };
    },
  },
  {
    id: "coa-modes",
    unit: 2,
    title: "Addressing modes",
    papers: 6,
    rule: "Find where the operand is, then what is there. For immediate and register modes there is no memory address, so write none. PC already points at the next instruction.",
    make(d) {
      const { adr, r1, xr, pc, mem } = d.until(() => {
        const adr = d.int(20, 60) * 10;
        const r1 = d.int(61, 90) * 10;
        const xr = d.int(2, 9) * 10;
        const pc = d.int(10, 19) * 10 + 2;
        const at = [adr, r1, adr + xr, pc + adr, r1 - 1];
        const ind = d.int(91, 99) * 10;
        if (new Set([...at, ind]).size < 6) return null;
        const v = d.distinct(5, 11, 99).map((x) => x * 5);
        return { adr, r1, xr, pc, mem: new Map([[adr, ind], [r1, v[0]], [adr + xr, v[1]], [pc + adr, v[2]], [r1 - 1, v[3]], [ind, v[4]]]) };
      });
      const row = (name: string, ea: number | null, value: number, why: string): Row => ({ name, cells: [ea === null ? word("none", "-") : num(ea), num(value)], why });
      return {
        ask: `An instruction's address field holds ${adr}. R1 holds ${r1}, the index register XR holds ${xr}, and PC holds ${pc}. Find the operand in each mode.`,
        given: [{ grid: { title: "Memory", head: ["Address", ...[...mem.keys()].sort((x, y) => x - y).map(String)], rows: [{ name: "Holds", cells: [...mem.entries()].sort((x, y) => x[0] - y[0]).map((e) => String(e[1])) }] } }],
        grids: [
          {
            head: ["Mode", "Effective address", "Operand"],
            rows: [
              row("Immediate", null, adr, "The address field is the operand itself."),
              row("Direct", adr, mem.get(adr)!, "The field is the address."),
              row("Indirect", mem.get(adr)!, mem.get(mem.get(adr)!)!, `Location ${adr} holds the address.`),
              row("Register (R1)", null, r1, "The operand is in R1."),
              row("Register indirect (R1)", r1, mem.get(r1)!, "R1 holds the address."),
              row("Autodecrement (R1)", r1 - 1, mem.get(r1 - 1)!, "R1 goes down by 1 first, then it is the address."),
              row("Indexed (XR)", adr + xr, mem.get(adr + xr)!, `${adr} + ${xr}.`),
              row("Relative", pc + adr, mem.get(pc + adr)!, `${pc} + ${adr}.`),
            ],
          },
        ],
      };
    },
  },
  {
    id: "coa-cla",
    unit: 2,
    title: "Carry look-ahead adder",
    papers: 4,
    rule: "G = A · B, P = A ⊕ B, the next carry = G + P · C, and S = P ⊕ C. Bit 0 is on the right.",
    make(d) {
      const { a, b, c0 } = d.until(() => {
        const [a, b, c0] = [d.int(3, 15), d.int(3, 15), d.int(0, 1)];
        return a + b + c0 > 9 && { a, b, c0 };
      });
      const [x, y] = [bitsOf(a, 4), bitsOf(b, 4)];
      let c = c0;
      const rows = range(0, 3).map((i): Row => {
        const [g, p] = [x[i] & y[i], x[i] ^ y[i]];
        const s = p ^ c;
        c = g | (p & c);
        return { name: `Bit ${i}`, cells: [num(g), num(p), num(c), num(s)], why: g ? "Both bits are 1, so a carry is made here." : p ? "One bit is 1, so a carry coming in is passed on." : "Both bits are 0, so any carry stops here." };
      });
      return { ask: `Add ${bin(a, 4)} and ${bin(b, 4)} with C0 = ${c0}.`, grids: [{ head: ["", "G", "P", "Next carry", "S"], rows }, { rows: [{ name: "Carry out and sum, five bits", cells: [bits(bin(a + b + c0, 5))], why: `${a} + ${b}${c0 ? " + 1" : ""} = ${a + b + c0}.` }] }] };
    },
  },
  {
    id: "coa-csa",
    unit: 2,
    title: "Carry save addition",
    papers: 3,
    rule: "In each column S is 1 when an odd number of bits are 1, and C is 1 when two or more are. C counts double, so shift it left before the last addition.",
    make(d) {
      const v = d.ints(3, 5, 15);
      const s = v[0] ^ v[1] ^ v[2];
      const c = (v[0] & v[1]) | (v[1] & v[2]) | (v[0] & v[2]);
      return {
        ask: `Add ${v.map((x) => bin(x, 4)).join(", ")} with one row of carry save adders, then an ordinary adder.`,
        grids: [{ head: ["", "Bits"], rows: [{ name: "S, four bits", cells: [bits(bin(s, 4))] }, { name: "C, four bits", cells: [bits(bin(c, 4))] }, { name: "C shifted left, five bits", cells: [bits(bin(c * 2, 5))] }, { name: "S + shifted C, six bits", cells: [bits(bin(s + 2 * c, 6))], why: `${s} + ${2 * c} = ${sum(v)}, the same as ${v.join(" + ")}.` }] }],
      };
    },
  },
  {
    id: "coa-seqmul",
    unit: 2,
    title: "Unsigned multiplication, shift and add",
    papers: 3,
    rule: "A starts at 0. When the last bit of Q is 1, add M to A, with the carry in C. Then shift C, A, Q right together.",
    make(d) {
      const [m, q0] = [d.int(5, 15), d.int(5, 15)];
      let a = 0;
      let q = q0;
      const rows = range(1, 4).map((i): Row => {
        const add = q & 1;
        if (add) a += m;
        const before = `C A Q is ${bin(a, 5)[0]} ${bin(a, 5).slice(1)} ${bin(q, 4)} before the shift.`;
        q = ((a & 1) << 3) | (q >> 1);
        a >>= 1;
        return { name: `Step ${i}`, cells: [choose(add ? "add M" : "nothing", ["add M", "nothing"]), bits(bin(a, 4)), bits(bin(q, 4))], why: before };
      });
      return { ask: `Multiply M = ${bin(m, 4)} by Q = ${bin(q0, 4)}, both unsigned.`, grids: [{ head: ["", "Before the shift", "A after", "Q after"], rows }, { rows: [{ name: "Product in decimal", cells: [num(m * q0)], why: "A and Q read together." }] }] };
    },
  },
  {
    id: "coa-booth",
    unit: 2,
    title: "Booth's multiplication",
    papers: 5,
    rule: "Look at Q0 and Q−1. For 10 do A = A − M, for 01 do A = A + M, for 00 or 11 nothing. Then shift A, Q, Q−1 right, keeping A's sign bit.",
    make(d) {
      const [m, q0] = d.until(() => {
        const [m, q] = [d.int(-15, 15), d.int(-15, 15)];
        const t = [...bin(q, 5), "0"].filter((c, i, a) => i && c !== a[i - 1]).length;
        return Math.abs(m) >= 3 && Math.abs(q) >= 3 && (m < 0 || q < 0) && t >= 2 && [m, q];
      });
      const opts = ["A − M", "A + M", "nothing"];
      let a = 0;
      let q = q0;
      let e = 0;
      const rows = range(1, 5).map((i): Row => {
        const pair = `${q & 1}${e}`;
        const op = pair === "10" ? 0 : pair === "01" ? 1 : 2;
        a = signed(bin((((a + (op === 0 ? -m : op === 1 ? m : 0)) % 32) + 32) % 32, 5));
        const mid = bin(a, 5);
        e = q & 1;
        q = ((a & 1) << 4) | ((q >> 1) & 15);
        a >>= 1;
        return { name: `Step ${i}`, cells: [bits(pair), choose(opts[op], opts), bits(bin(a, 5)), bits(bin(q, 5)), num(e)], why: `A is ${mid} before the shift.` };
      });
      return {
        ask: `Multiply M = ${m} by Q = ${q0} in five bits.`,
        grids: [
          { rows: [{ name: "M", cells: [bits(bin(m, 5))] }, { name: "−M", cells: [bits(bin(-m, 5))] }, { name: "Q", cells: [bits(bin(q0, 5))] }] },
          { head: ["", "Q0 Q−1", "Then", "A after", "Q after", "Q−1 after"], rows },
          { rows: [{ name: "Product in decimal", cells: [num(m * q0)], why: "A and Q read together as a ten-bit two's complement number." }] },
        ],
      };
    },
  },
  {
    id: "coa-bitpair",
    unit: 2,
    title: "Bit-pair recoding",
    papers: 4,
    rule: "Put a 0 after the last bit, and take the bits in threes from the right, each sharing one with the last. 000 and 111 give 0, 001 and 010 give +1, 011 gives +2, 100 gives −2, 101 and 110 give −1.",
    make(d) {
      const [m, q] = d.until(() => {
        const [m, q] = [d.int(-15, 15), d.int(-31, 31)];
        return Math.abs(m) >= 3 && Math.abs(q) >= 6 && [m, q];
      });
      const b = bitsOf(q, 6);
      const rows = range(0, 2).map((i): Row => {
        const [hi, mid, lo] = [b[2 * i + 1], b[2 * i], i ? b[2 * i - 1] : 0];
        const v = -2 * hi + mid + lo;
        return { name: `Pair ${i + 1}`, cells: [bits(`${hi}${mid}${lo}`), num(v), num(v * m * 4 ** i)], why: `${v} × ${m} × ${4 ** i}.` };
      });
      return { ask: `Multiply ${m} by ${q}, with ${q} recoded from ${bin(q, 6)}.`, grids: [{ head: ["", "Three bits", "Digit", "Partial product in decimal"], rows }, { rows: [{ name: "Product", cells: [num(m * q)], why: "The partial products added up. Six bits need only three of them." }] }] };
    },
  },
  {
    id: "coa-restoring",
    unit: 2,
    title: "Restoring division",
    papers: 3,
    rule: "Shift A, Q left and do A = A − M. If A is negative the new Q bit is 0 and M is added back. If not, the bit is 1.",
    make(d) {
      const [n, m] = d.until(() => {
        const [n, m] = [d.int(6, 15), d.int(2, 6)];
        return n > m && n % m !== 0 && [n, m];
      });
      let a = 0;
      let q = n;
      const rows = range(1, 4).map((i): Row => {
        a = (a << 1) | (q >> 3);
        q = (q << 1) & 15;
        const shifted = a;
        const low = a - m < 0;
        if (!low) {
          a -= m;
          q |= 1;
        }
        return { name: `Step ${i}`, cells: [bits(bin(shifted, 5)), yes(low), bits(bin(a, 5)), bits(bin(q, 4))], why: low ? `${shifted} − ${m} is negative, so A goes back to ${shifted}.` : `${shifted} − ${m} = ${a}.` };
      });
      return { ask: `Divide ${n} by ${m}. Q is four bits (${bin(n, 4)}), and A and M are five (M is ${bin(m, 5)}).`, grids: [{ head: ["", "A after the shift", "A − M negative", "A after", "Q after"], rows }, { rows: [{ name: "Quotient", cells: [num(Math.floor(n / m))], why: "It is in Q." }, { name: "Remainder", cells: [num(n % m)], why: "It is in A." }] }] };
    },
  },
  {
    id: "coa-nonrestoring",
    unit: 2,
    title: "Non-restoring division",
    papers: 3,
    rule: "Shift A, Q left. If A was negative do A = A + M, otherwise A = A − M. The new Q bit is 1 when A is now not negative. At the end add M once if A is negative.",
    make(d) {
      const [n, m] = d.until(() => {
        const [n, m] = [d.int(6, 15), d.int(2, 6)];
        return n > m && n % m !== 0 && [n, m];
      });
      let a = 0;
      let q = n;
      const rows = range(1, 4).map((i): Row => {
        const plus = a < 0;
        a = a * 2 + (q >> 3);
        q = (q << 1) & 15;
        const mid = a;
        a += plus ? m : -m;
        if (a >= 0) q |= 1;
        return { name: `Step ${i}`, cells: [choose(plus ? "A + M" : "A − M", ["A − M", "A + M"]), bits(bin(a, 5)), bits(bin(q, 4))], why: `A is ${mid} after the shift, then ${mid} ${plus ? "+" : "−"} ${m} = ${a}.` };
      });
      const fixed = a < 0 ? a + m : a;
      return { ask: `Divide ${n} by ${m}. Q is four bits (${bin(n, 4)}), and A and M are five (M is ${bin(m, 5)}).`, grids: [{ head: ["", "After the shift", "A after", "Q after"], rows }, { rows: [{ name: "Add M at the end", cells: [yes(a < 0)] }, { name: "Quotient", cells: [num(Math.floor(n / m))] }, { name: "Remainder", cells: [num(fixed)] }] }] };
    },
  },
  {
    id: "coa-ieee",
    unit: 2,
    title: "IEEE 754, single precision",
    papers: 4,
    rule: "Write the number in binary as 1.f × 2^e. The exponent field is e + 127 in 8 bits, and the fraction is f with zeros added up to 23 bits.",
    make(d) {
      const v = (d.next() < 0.5 ? -1 : 1) * (d.int(2, 60) + d.pick([0.5, 0.25, 0.75, 0.125, 0.375, 0.625, 0.875]));
      const e = Math.floor(Math.log2(Math.abs(v)));
      const frac = (Math.abs(v) / 2 ** e - 1).toString(2).slice(2);
      const view = new DataView(new ArrayBuffer(4));
      view.setFloat32(0, v);
      return {
        ask: `Write ${v} in IEEE 754 single precision.`,
        grids: [
          {
            head: ["", ""],
            rows: [
              { name: "Sign bit", cells: [num(v < 0 ? 1 : 0)] },
              { name: `${Math.abs(v)} in binary`, cells: [{ want: Math.abs(v).toString(2), as: "frac" }] },
              { name: "e", cells: [num(e)], why: `The point moves ${e} ${e === 1 ? "place" : "places"} left.` },
              { name: "Exponent field, 8 bits", cells: [bits(bin(e + 127, 8))], why: `${e} + 127 = ${e + 127}.` },
              { name: "Fraction (zeros at the end may be left out)", cells: [{ want: frac, as: "frac" }] },
              { name: "All 32 bits in hex", cells: [bits(view.getUint32(0).toString(16).toUpperCase().padStart(8, "0"))] },
            ],
          },
        ],
      };
    },
  },
  {
    id: "coa-pipe",
    unit: 3,
    title: "Pipeline timing and speedup",
    papers: 8,
    rule: "The clock must fit the slowest stage plus the latch. n instructions in k stages take k + n − 1 cycles.",
    make(d) {
      const k = d.int(4, 6);
      const t = d.ints(k, 5, 20).map((v) => v * 10);
      const latch = d.pick([5, 10]);
      const n = d.pick([50, 100, 200, 1000]);
      const cycle = Math.max(...t) + latch;
      const [one, all] = [sum(t), (k + n - 1) * cycle];
      return {
        ask: `A pipeline has ${k} stages of ${t.join(", ")} ns, and each latch adds ${latch} ns. Run ${n} instructions.`,
        grids: [
          {
            head: ["", ""],
            rows: [
              { name: "Clock cycle (ns)", cells: [num(cycle)], why: `${Math.max(...t)} + ${latch}.` },
              { name: "One instruction with no pipeline (ns)", cells: [num(one)] },
              { name: `All ${n} with no pipeline (ns)`, cells: [num(one * n)] },
              { name: "Cycles with the pipeline", cells: [num(k + n - 1)], why: `${k} + ${n} − 1.` },
              { name: `All ${n} with the pipeline (ns)`, cells: [num(all)] },
              { name: "Speedup", cells: [num((one * n) / all, 2)], why: `With endless instructions it would reach ${fix(one / cycle, 2)}.` },
            ],
          },
        ],
      };
    },
  },
  {
    id: "coa-hazard",
    unit: 3,
    title: "Data hazards: the stalls",
    papers: 5,
    rule: "Five stages: IF, ID, EX, MEM, WB. There is no forwarding. A register is written in the first half of WB and read in the second half of ID, so an instruction's ID can be in the same cycle as the WB it waits for. The next instruction stays in IF until ID is free.",
    make(d) {
      const ops = ["ADD", "SUB", "AND", "OR", "MUL"];
      const { code, at } = d.until(() => {
        const regs = d.distinct(8, 1, 12).map((r) => `R${r}`);
        const code = range(0, 3).map((i) => {
          const from = i && d.next() < 0.6 ? d.int(Math.max(0, i - 2), i - 1) : -1;
          return { op: d.pick(ops), to: regs[i], a: from >= 0 ? regs[from] : regs[4 + i], b: regs[d.int(4, 7)] };
        });
        const needs = code.map((c, i) => range(0, i - 1).filter((j) => code[j].to === c.a || code[j].to === c.b));
        const at = pipeline(needs);
        return at[3][4] >= 10 && { code, at };
      });
      return {
        ask: "Write the cycle in which each instruction finishes each stage.",
        given: [{ text: code.map((c, i) => `I${i + 1}: ${c.op} ${c.to}, ${c.a}, ${c.b}`).join("\n") }],
        grids: [
          {
            head: ["", "IF", "ID", "EX", "MEM", "WB"],
            rows: at.map((r, i) => {
              const wait = i ? r[1] - at[i - 1][1] - 1 : 0;
              const src = i ? range(0, i - 1).filter((j) => code[j].to === code[i].a || code[j].to === code[i].b) : [];
              return { name: `I${i + 1}`, cells: r.map((v) => num(v)), why: wait > 0 ? `It waits ${wait} ${wait === 1 ? "cycle" : "cycles"} for ${src.map((j) => `I${j + 1} to write ${code[j].to}`).join(" and ")}.` : undefined };
            }),
          },
          { rows: [{ name: "Cycles in all", cells: [num(at[3][4])] }, { name: "Cycles lost to stalls", cells: [num(at[3][4] - 8)], why: "Without hazards four instructions take 5 + 4 − 1 = 8 cycles." }] },
        ],
      };
    },
  },
  {
    id: "coa-direct",
    unit: 4,
    title: "Direct-mapped cache",
    rule: "Block = address ÷ words in a block, rounded down. Line = block mod lines. Tag = block ÷ lines, rounded down. It is a hit when the line already holds that tag.",
    make(d) {
      const [lines, words] = [d.pick([4, 8]), d.pick([2, 4])];
      const { refs, rows, hits } = d.until(() => {
        const some = d.distinct(4, 0, lines * words * 4 - 1);
        const refs = range(0, 7).map((i) => (i < 3 ? some[i] : d.next() < 0.55 ? d.pick(some) + (d.next() < 0.4 ? 1 : 0) : d.pick([0, 1, 2, 3]) * lines * words + (some[0] % (lines * words))));
        const held = new Map<number, number>();
        const rows = refs.map((r): Row => {
          const block = Math.floor(r / words);
          const [line, tag] = [block % lines, Math.floor(block / lines)];
          const hit = held.get(line) === tag;
          const was = held.get(line);
          held.set(line, tag);
          return { name: String(r), cells: [num(block), num(line), num(tag), choose(hit ? "hit" : "miss", ["hit", "miss"])], why: hit ? undefined : was === undefined ? `Line ${line} was empty.` : `Line ${line} held tag ${was}.` };
        });
        const hits = rows.filter((r) => (r.cells[3] as { want: string }).want === "hit").length;
        return hits >= 2 && hits <= 5 && new Set(refs).size >= 5 && { refs, rows, hits };
      });
      return { ask: `A cache has ${lines} lines of ${words} words and starts empty. Follow the word addresses ${refs.join(", ")}.`, grids: [{ head: ["Address", "Block", "Line", "Tag", "Result"], rows }, { rows: [{ name: "Hit ratio", cells: [num(hits / 8, 3)], why: `${hits} of 8.` }] }] };
    },
  },
  {
    id: "coa-lru",
    unit: 4,
    title: "Page replacement",
    rule: "While a frame is empty, a new page takes it. After that FIFO throws out the page that came in first. LRU throws out the page used longest ago.",
    make(d) {
      const kind = d.pick(["FIFO", "LRU"]);
      const { refs, rows, faults } = d.until(() => {
        const refs = d.ints(10, 0, 5);
        if (refs.some((r, i) => i && r === refs[i - 1])) return null;
        let held: number[] = [];
        let faults = 0;
        const rows = refs.map((p): Row => {
          const has = held.includes(p);
          let out: number | undefined;
          if (has) {
            if (kind === "LRU") held = [...held.filter((x) => x !== p), p];
          } else {
            faults++;
            if (held.length === 3) out = held[0];
            held = [...held.filter((x) => x !== out), p];
          }
          return { name: `Page ${p}`, cells: [set([...held].sort()), yes(!has)], why: out === undefined ? undefined : `${out} goes: it ${kind === "FIFO" ? "came in first" : "was used longest ago"}.` };
        });
        return faults >= 6 && faults <= 8 && { refs, rows, faults };
      });
      return { ask: `Three frames are empty. Follow the pages ${refs.join(", ")} with ${kind}.`, grids: [{ head: ["", "Pages held after", "Page fault"], rows }, { rows: [{ name: "Page faults", cells: [num(faults)] }] }] };
    },
  },
];
