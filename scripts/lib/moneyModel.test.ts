import { describe, expect, it } from "vitest";
import { checkReading, proposalEvidence, proposalKey } from "./moneyModel.mjs";

// Made-up messages in a shape no template reads.
const UPI = "Dear Customer, Rs 1,250.50 was taken from Acct XX123 on 14-Dec-26 for A CAFE (UPI Ref 612345678901). Not you? Call 1800 000 000.";
const CARD = "Your ICICI Bank Credit Card XX4321 was used for INR 899.00 at AN APP STORE on 13/12/2026. Avl limit INR 12,000.00.";
const AT = "2026-12-14T09:10:00.000Z";

const reading = (r: Record<string, unknown>) => ({
  direction: "out",
  kind: "upi",
  amount: "1,250.50",
  date: "14-Dec-26",
  party: "A CAFE",
  reference: "612345678901",
  ...r,
});

describe("a model's reading of a message no template reads", () => {
  it("becomes the entry the message bears out, keyed by its reference", () => {
    expect(checkReading(UPI, reading({}), AT)).toEqual({
      entry: { account: "savings", direction: "out", kind: "upi", date: "2026-12-14", paise: 125_050, party: "A CAFE", ref: "rrn:612345678901" },
      key: "rrn:612345678901",
    });
  });

  it("takes the account and kind from the message's words over the model's, and keys a card spend by its fields", () => {
    const card = reading({ kind: "transfer", amount: "INR 899.00", date: "13/12/2026", party: "AN APP STORE", reference: "" });
    expect(checkReading(CARD, card, AT)).toEqual({
      entry: { account: "credit", direction: "out", kind: "card", date: "2026-12-13", paise: 89_900, party: "AN APP STORE", ref: null },
      key: "credit|out|2026-12-13|89900|AN APP S",
    });
  });

  it("finds the name as the message spells it, whatever spaces the model dropped", () => {
    expect(checkReading(UPI, reading({ party: "ACAFE" }), AT)?.entry.party).toBe("A CAFE");
  });

  it("turns away an amount the message doesn't write after its currency, or gives as a balance or limit", () => {
    expect(checkReading(UPI, reading({ amount: "1,250.00" }), AT)).toBeNull();
    // 123 is in the message, but as an account number.
    expect(checkReading(UPI, reading({ amount: "123" }), AT)).toBeNull();
    expect(checkReading(CARD, reading({ amount: "12,000.00", party: "AN APP STORE", reference: "" }), AT)).toBeNull();
  });

  it("turns away a name the message doesn't carry, or one with an account or card number", () => {
    expect(checkReading(UPI, reading({ party: "A COFFEE HOUSE" }), AT)).toBeNull();
    expect(checkReading(UPI, reading({ party: "A" }), AT)).toBeNull();
    expect(checkReading(UPI, reading({ party: "XX123" }), AT)).toBeNull();
    expect(checkReading(UPI, reading({ party: "Acct XX123" }), AT)).toBeNull();
    expect(checkReading(UPI, null, AT)).toBeNull();
  });

  it("proposes nothing for a payment received on the credit card: the savings debit logs it", () => {
    const paid = "Dear Customer, we have received payment of INR 4,500.00 towards your ICICI Bank Credit Card XX4321 on 13-Dec-26.";
    expect(checkReading(paid, reading({ amount: "4,500.00", party: "Dear Customer", reference: "" }), AT)).toBeNull();
  });

  it("refuses a code, a reminder or an offer, whatever the model says", () => {
    const otp = "123456 is the OTP for your transaction of INR 2,000.00 at A SHOP. Do not share it. -ICICI Bank";
    const due = "Reminder: EMI of Rs 3,200.00 for loan XX987 is due on 20-Dec-26. -ICICI Bank";
    expect(checkReading(otp, reading({ amount: "2,000.00", party: "A SHOP", reference: "" }), AT)).toBeNull();
    expect(checkReading(due, reading({ kind: "emi", amount: "3,200.00", party: "loan", reference: "" }), AT)).toBeNull();
  });

  it("needs the message to say which way the money went, and lets the model break a tie", () => {
    const bare = "ICICI Bank: Rs 500.00 A SHOP 14-Dec-26 UPI 612345678901";
    expect(checkReading(bare, reading({ amount: "500.00", party: "A SHOP" }), AT)).toBeNull();
    const both = "Acct XX123 debited for Rs 200.00 on 14-Dec-26; A FRIEND credited. UPI:612345678901";
    expect(checkReading(both, reading({ amount: "200.00", party: "A FRIEND" }), AT)?.entry.direction).toBe("out");
  });

  it("takes the message's one reference over a made-up one, and takes the message's own date over one the model rewrote", () => {
    expect(checkReading(UPI, reading({ reference: "999999999999" }), AT)?.entry.ref).toBe("rrn:612345678901");
    const two = UPI.replace("(UPI Ref 612345678901)", "(UPI Ref 612345678901, order 798765432109)");
    expect(checkReading(two, reading({ reference: "999999999999" }), AT)?.entry.ref).toBeNull();
    expect(checkReading(two, reading({ reference: "798765432109" }), AT)?.entry.ref).toBe("rrn:798765432109");
    expect(checkReading(UPI, reading({ date: "2026-12-14T00:00:00" }), AT)?.entry.date).toBe("2026-12-14");
    expect(checkReading(UPI, reading({ date: "" }), AT)?.entry.date).toBe("2026-12-14");
  });

  it("falls back to the day the message arrived when it writes no date, or one ahead of it", () => {
    const undated = "Rs 300.00 was taken from Acct XX123 for A BOOKSHOP. UPI Ref 612345678901.";
    expect(checkReading(undated, reading({ amount: "300.00", party: "A BOOKSHOP", date: "" }), AT)?.entry.date).toBe("2026-12-14");
    const ahead = UPI.replace("14-Dec-26", "20-Dec-26");
    expect(checkReading(ahead, reading({ date: "20-Dec-26" }), AT)?.entry.date).toBe("2026-12-14");
  });

  it("keys a message the same way every time, and says where it came from without its words", () => {
    expect(proposalKey(UPI)).toBe(proposalKey(UPI));
    expect(proposalKey(UPI)).not.toBe(proposalKey(CARD));
    expect(proposalKey(UPI)).toMatch(/^payment:[0-9a-f]{16}$/);
    expect(proposalEvidence("text", AT)).toBe("A text at 14:40, read by this Mac's model");
  });
});
