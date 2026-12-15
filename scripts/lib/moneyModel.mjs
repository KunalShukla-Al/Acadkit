/**
 * A local model for the ICICI messages no template reads (docs/money.md). llama.cpp runs a small
 * model on this Mac, held to a JSON shape, to find a message's amount, name, date and reference.
 * The message's own words decide the rest: whether it can be a payment at all, the account, the
 * direction and, where it names one, the kind. A model this small is no judge of what is a payment,
 * so it isn't asked. A reading counts only when the message carries what
 * the model found, so a made-up payment never reaches the phone. What goes up is a proposal of
 * parsed fields to confirm, never the message's text.
 */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { access } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { entryKey, toISO, toPaise } from "../../packages/core/src/icici.ts";
import { indianDay } from "./money.mjs";

const run = promisify(execFile);

export const MODEL = process.env.MONEY_MODEL ?? path.join(os.homedir(), ".config/acadkit/models/qwen2.5-1.5b-instruct-q4_k_m.gguf");
export const LLAMA = process.env.MONEY_LLAMA ?? "/opt/homebrew/bin/llama-completion";

const KINDS = ["upi", "card", "autopay", "standing", "bill", "emi", "transfer", "cash", "deposit", "interest", "charge", "refund"];

/** What the model must answer: every field, every time. */
export const SCHEMA = {
  type: "object",
  properties: {
    direction: { enum: ["out", "in"] },
    kind: { enum: KINDS },
    amount: { type: "string" },
    date: { type: "string" },
    party: { type: "string" },
    reference: { type: "string" },
  },
  required: ["direction", "kind", "amount", "date", "party", "reference"],
  additionalProperties: false,
};

const SYSTEM = [
  "You read one message from ICICI Bank and report the payment it records.",
  "Copy amount, date, party and reference exactly as the message writes them, spaces included.",
  "party is the merchant or person paid, or who paid, never an account number. reference is the transaction's reference number.",
  "Leave reference or date empty when the message gives none.",
  "direction is out for money leaving the account and in for money arriving.",
  "kind is upi, card, autopay, standing, bill, emi, transfer, cash, deposit, interest, charge or refund.",
].join(" ");

/** Words that mark a message as no payment: a code, a reminder, an offer, a failure. */
const NOT_A_PAYMENT = /\b(?:otp|one[- ]time password|due on|is due|will be (?:debited|deducted)|reminder|pre-?approved|apply now|offer|declined|failed|unsuccessful|could not)\b/i;
const MONEY_IN = /\b(?:credited|received|deposited|refund(?:ed)?|reversed|cashback)\b/i;
const MONEY_OUT = /\b(?:debited|taken|spent|used|paid|sent|withdrawn|deducted)\b/i;

/** Every date the message writes, in the forms ICICI uses, as YYYY-MM-DD. */
function datesIn(text) {
  const dates = text.matchAll(/\b(?:\d{1,2}[-/ ][A-Za-z]{3,9}[-/ ](?:\d{4}|\d{2})|\d{1,2}[-/.]\d{1,2}[-/.](?:\d{4}|\d{2})|[A-Za-z]{3,9} \d{1,2},? \d{4}|\d{4}-\d{2}-\d{2})\b/g);
  return [...new Set([...dates].map((m) => toISO(m[0])).filter(Boolean))];
}

/** The days between two YYYY-MM-DD dates. */
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/** Every amount the message writes after Rs, INR or ₹, in paise, but a balance or a limit. */
function amountsIn(text) {
  return [...text.matchAll(/(?:rs\.?|inr|₹)\s*(\d[\d,]*(?:\.\d{1,2})?)/gi)]
    .filter((m) => !/(?:bal(?:ance)?|avl|available|limit)\W*(?:is\W*)?$/i.test(text.slice(Math.max(0, m.index - 24), m.index)))
    .map((m) => toPaise(m[1]));
}

/** The way money moved, from the message's words; the model's say only breaks a tie ("debited … credited"). */
function directionIn(text, said) {
  const into = MONEY_IN.test(text);
  const out = MONEY_OUT.test(text);
  if (into && out) return said === "in" || said === "out" ? said : null;
  return into ? "in" : out ? "out" : null;
}

/** The kind the message names, or null when it names none. */
function kindIn(text, account) {
  if (/\brefund|\brevers/i.test(text)) return "refund";
  if (/\binterest\b/i.test(text)) return "interest";
  if (account === "credit") return /\b(?:charges?|fees?)\b/i.test(text) ? "charge" : "card";
  if (/\bUPI\b/i.test(text)) return "upi";
  if (/\b(?:IMPS|NEFT|RTGS)\b/i.test(text)) return "transfer";
  if (/\b(?:autopay|e-?mandate|mandate)\b/i.test(text)) return "autopay";
  if (/\bEMI\b/.test(text)) return "emi";
  if (/\bdebit card\b/i.test(text)) return "card";
  return null;
}

/** The name as the message spells it, matched whatever the spaces or case; never an account number. */
function nameIn(text, said) {
  const letters = [...String(said ?? "").replace(/\s+/g, "")];
  if (letters.length < 2 || letters.length > 120) return null;
  const pattern = letters.map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s*");
  const party = new RegExp(pattern, "i").exec(text)?.[0].trim();
  if (!party || /x{2,}\d{2,}/i.test(party) || /^(?:acc?t\.?|a\/c)?x+\d+$/i.test(party.replace(/\s+/g, ""))) return null;
  return party;
}

/**
 * The entry a reading stands for, or null when the message doesn't bear it out. The amount must be
 * one the message writes after its currency, the name a run of its words, and a reference twelve
 * of its digits, or else the one twelve-digit number it writes. The date is the model's if the message writes it, else the one date the message
 * writes, else the day it arrived; never later than that day, nor more than 45 days before. A
 * payment received on the credit card is the savings account's debit seen from the other side,
 * which that debit logs, so it proposes nothing.
 */
export function checkReading(text, reading, at) {
  const flat = text.replace(/\s+/g, " ");
  if (!reading || NOT_A_PAYMENT.test(flat)) return null;

  const account = /\bcredit card\b/i.test(flat) ? "credit" : "savings";
  const direction = directionIn(flat, reading.direction);
  const kind = kindIn(flat, account) ?? (KINDS.includes(reading.kind) ? reading.kind : null);
  if (!direction || !kind || (account === "credit" && direction === "in" && kind !== "refund")) return null;

  const said = String(reading.amount ?? "").replace(/^(?:rs\.?|inr|₹)\s*/i, "").trim();
  if (!/^\d[\d,]*(?:\.\d{1,2})?$/.test(said)) return null;
  const paise = toPaise(said);
  if (!paise || !amountsIn(flat).includes(paise)) return null;

  const party = nameIn(flat, reading.party);
  if (!party) return null;

  const arrived = indianDay(at);
  const written = String(reading.date ?? "").trim();
  const dates = datesIn(flat);
  const day = written && flat.includes(written) ? toISO(written) : dates.length === 1 ? dates[0] : null;
  const date = day && day <= arrived && daysBetween(day, arrived) <= 45 ? day : arrived;

  const said12 = String(reading.reference ?? "").replace(/\D/g, "");
  const written12 = [...new Set(flat.match(/(?<!\d)\d{12}(?!\d)/g) ?? [])];
  const digits = said12.length === 12 && written12.includes(said12) ? said12 : written12.length === 1 ? written12[0] : null;
  const ref = digits && ["upi", "transfer", "autopay"].includes(kind) ? `rrn:${digits}` : null;

  const entry = { account, direction, kind, date, paise, party, ref };
  return { entry, key: entryKey(entry) };
}

/** Whether this Mac has the model and llama.cpp to run it. */
export async function modelReady() {
  try {
    await Promise.all([access(MODEL), access(LLAMA)]);
    return true;
  } catch {
    return false;
  }
}

/** The model's reading of one message, or null when it gave nothing that parses. */
export async function readMessage(text) {
  const { stdout } = await run(
    LLAMA,
    ["-m", MODEL, "-sys", SYSTEM, "-p", text, "-j", JSON.stringify(SCHEMA), "--temp", "0", "-n", "200", "-st", "--no-display-prompt", "--simple-io", "--no-warmup", "-lv", "0"],
    { timeout: 120_000, maxBuffer: 1 << 20 }
  );
  const json = stdout.slice(stdout.indexOf("{"), stdout.lastIndexOf("}") + 1);
  try {
    return JSON.parse(json);
  } catch {
    return null;
  }
}

/** A suggestion's key for a message: the same text always gives the same key, so a rerun adds nothing. */
export const proposalKey = (text) => `payment:${createHash("sha256").update(text).digest("hex").slice(0, 16)}`;

/** "A text at 14:32": where the proposal came from, without a word of the message. */
export function proposalEvidence(source, at) {
  const time = new Date(at).toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" });
  return `${source === "email" ? "An email" : "A text"} at ${time}, read by this Mac's model`;
}
