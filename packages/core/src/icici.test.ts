import { describe, expect, it } from "vitest";
import { entryKey, parseEmail, parseStatementRow, parseText, partyKey, sameParty, toISO, toPaise } from "./icici.ts";
import type { Entry, Event } from "./icici.ts";

// ICICI's wording, with every name, reference, account digit and balance replaced.

const entryOf = (e: Event | null): Entry => {
  if (e?.type !== "entry") throw new Error(`not an entry: ${JSON.stringify(e)}`);
  return e.entry;
};

describe("toPaise", () => {
  it("reads Indian grouping and short decimals without rounding", () => {
    expect(toPaise("1,50,000.00")).toBe(15_000_000);
    expect(toPaise("2154.5")).toBe(215_450);
    expect(toPaise("50000")).toBe(5_000_000);
    expect(toPaise("0.10")).toBe(10);
  });
});

describe("toISO", () => {
  it("reads every date ICICI writes", () => {
    expect(toISO("30-Nov-26")).toBe("2026-11-30");
    expect(toISO("01-DEC-26")).toBe("2026-12-01");
    expect(toISO("25-Nov-2026")).toBe("2026-11-25");
    expect(toISO("02/12/2026")).toBe("2026-12-02");
    expect(toISO("8/3/2026")).toBe("2026-03-08");
    expect(toISO("06-11-2026")).toBe("2026-11-06");
    expect(toISO("2026-08-25")).toBe("2026-08-25");
    expect(toISO("25.06.2026")).toBe("2026-06-25");
    expect(toISO("Nov 20, 2026")).toBe("2026-11-20");
    expect(toISO("2 September 2025")).toBe("2025-09-02");
  });
  it("refuses what isn't a date", () => {
    expect(toISO("Until Cancelled")).toBeNull();
    expect(toISO("31-Foo-26")).toBeNull();
    expect(toISO("13/13/2026")).toBeNull();
  });
});

describe("names", () => {
  it("strips the card prefix, titles and punctuation", () => {
    expect(partyKey("VIN*Zepto")).toBe("ZEPTO");
    expect(partyKey("Mr A PERSON")).toBe("A PERSON");
    expect(partyKey("M S BIG HOSPITAL")).toBe("BIG HOSPITAL");
  });
  it("matches a name ICICI cut at a different length", () => {
    expect(sameParty("ZEPTO MAR", "ZEPTO MARKETPLA")).toBe(true);
    expect(sameParty("VIN*Zepto", "ZEPTO MARKETPLA")).toBe(true);
    expect(sameParty("ZOMATO LTD", "ZOMATO LIMITED")).toBe(false);
    expect(sameParty("RAJ", "RAJESH STORES")).toBe(false);
  });
});

describe("parseText: spends", () => {
  it("reads a UPI payment, keyed on its reference", () => {
    const e = entryOf(
      parseText(
        "ICICI Bank Acct XX000 debited for Rs 17250.00 on 01-Dec-26; A LANDLORD credited. UPI:111111111111. Call 1800XXXX for dispute. SMS BLOCK 000 to 9XXXXXXXXX",
      ),
    );
    expect(e).toEqual({ account: "savings", direction: "out", kind: "upi", date: "2026-12-01", paise: 1_725_000, party: "A LANDLORD", ref: "rrn:111111111111" });
  });

  it("reads a debit card purchase and a standing instruction by their merchant code", () => {
    const card = entryOf(parseText("Rs. 323.00 debited from ICICI Bank Acc XX000 on 26-Nov-26 VIN*A SHOP . Bal Rs. 9,999.00. If not you call 1800XXXX"));
    expect(card).toMatchObject({ kind: "card", paise: 32_300, party: "VIN*A SHOP", ref: null });
    const si = entryOf(parseText("Rs. 2,003.60 debited from ICICI Bank Acc XX000 on 09-Dec-26 VSI*AN APP . Bal Rs. 9,999.00 If not you call 1800XXXX"));
    expect(si).toMatchObject({ kind: "standing", paise: 200_360, party: "VSI*AN APP" });
  });

  it("reads the three autopay wordings", () => {
    const texts = [
      "Rs 139.00 successfully debited from ICICI Bank XX000 on 30-Nov-26 towards A MUSIC APP via UPI AutoPay mandate . RRN: 222222222222",
      "Rs 89.00 debited from ICICI Bank Savings Account XX000 on 21-Jul-26 towards A MUSIC APP for UPI Mandate AutoPay Retrieval Ref No.222222222222",
      "Rs 3499.00 debited from ICICI Bank Savings Account XX000 on 19-Apr-26 towards A MUSIC APP for Subscription for AutoPay Retrieval Ref No.222222222222",
      "Your account has been successfully debited with Rs 50.00 on 11-Feb-25 towards A MUSIC APP for UPI Mandate AutoPay, RRN 222222222222-ICICI Bank.",
    ];
    for (const t of texts) expect(entryOf(parseText(t))).toMatchObject({ kind: "autopay", party: "A MUSIC APP", ref: "rrn:222222222222" });
  });

  it("reads net banking debits by their Info code", () => {
    const info = (code: string) => parseText(`ICICI Bank Acc XX000 debited Rs. 17,857.86 on 01-Dec-26 Info${code}.Avl Bal Rs. 9,999.00.To dispute call 1800XXXX`);
    expect(entryOf(info("BIL*BPAY*0000"))).toMatchObject({ kind: "bill", party: "Bill pay" });
    expect(entryOf(info("BIL*INFT*AB12"))).toMatchObject({ kind: "transfer", paise: 1_785_786 });
    expect(entryOf(info("BIL*Consumer "))).toMatchObject({ kind: "emi", party: "Loan EMI" });
    expect(entryOf(info("CASH PAID:SEL"))).toMatchObject({ kind: "cash" });
    expect(entryOf(info("TDS on Cash W"))).toMatchObject({ kind: "charge" });
    expect(info("SOMETHING NEW")).toBeNull();
  });

  it("reads an IMPS transfer out", () => {
    const e = entryOf(parseText("ICICI Bank Acct XX000 debited with Rs 119,973.00 on 22-Dec-25 & Acct XX999 credited.IMPS:333333333333. Call 1800XXXX for dispute"));
    expect(e).toMatchObject({ kind: "transfer", paise: 11_997_300, party: "Acct XX999", ref: "rrn:333333333333" });
  });
});

describe("parseText: confirmations name a debit that has its own text", () => {
  it("names a standing instruction, a bill and a card bill", () => {
    expect(
      parseText("We have successfully processed payment of INR 75.00 to Merchant An App Store Limited, as per Standing Instruction Abc123Def4 on 02/12/2026 for ICICI Bank Debit Card 0000."),
    ).toEqual({ type: "confirm", kind: "standing", date: "2026-12-02", paise: 7_500, party: "An App Store Limited" });
    expect(
      parseText("Dear Customer, we have successfully processed the payment of INR 1999.00 for An App, as per the Standing Instruction Abc123Def4, on 29/11/2025 for your ICICI Bank Debit Card 0000."),
    ).toMatchObject({ type: "confirm", kind: "standing", party: "An App" });
    expect(parseText("VIL bill of Rs 532.18 for Mobile Number 9XXXXXXXXX paid on 01-12-2026 05:18 PM. Txn ID: IC0000-ICICI Bank")).toEqual({
      type: "confirm",
      kind: "bill",
      date: "2026-12-01",
      paise: 53_218,
      party: "VIL",
    });
    expect(parseText("Dear Customer, Payment of INR 17,857.86 has been received on your ICICI Bank Credit Card Account 6xxx0000 on 01-DEC-26.Thank you.")).toMatchObject({
      type: "confirm",
      kind: "emi",
      paise: 1_785_786,
    });
  });
});

describe("parseText: money in", () => {
  it("reads UPI from a person", () => {
    const e = entryOf(parseText("Dear Customer, Acct XX000 is credited with Rs 3200.00 on 28-Nov-26 from A FRIEND. UPI:444444444444-ICICI Bank."));
    expect(e).toMatchObject({ direction: "in", kind: "upi", party: "A FRIEND", ref: "rrn:444444444444" });
  });

  it("reads NEFT, RTGS, cash deposits and card refunds by their Info", () => {
    const info = (i: string) =>
      entryOf(parseText(`ICICI Bank Account XX000 credited:Rs. 1,50,000.00 on 25-Nov-26. Info ${i}. Available Balance is Rs. 9,99,999.00.`));
    expect(info("NEFT-ABCD0000000000-A PARENT")).toMatchObject({ kind: "transfer", party: "A PARENT", ref: "neft:ABCD0000000000" });
    expect(info("RTGS-ABCD0000000000-A PARENT")).toMatchObject({ kind: "transfer", ref: "rtgs:ABCD0000000000" });
    expect(info("CAM*00000OAR*CA")).toMatchObject({ kind: "deposit", party: "Cash deposit" });
    expect(info("BY CASH -A BRANCH")).toMatchObject({ kind: "deposit" });
    expect(info("VISA REF A SHOP")).toMatchObject({ kind: "refund", party: "A SHOP" });
    const your = parseText("Your ICICI Bank Account XX000 credited:Rs. 500.00 on 25-Nov-26. Info CAM*00000OAR*CA. Available Balance is Rs. 9,999.00.");
    expect(entryOf(your)).toMatchObject({ kind: "deposit", paise: 50_000 });
  });

  it("reads a UPI reversal as undoing the payment it names", () => {
    const e = entryOf(parseText("Dear Customer, your ICICI Bank Account XXX000 has been credited with Rs 70.00 on 16-Mar-26 as reversal of transaction with UPI: 555555555555."));
    expect(e).toMatchObject({ direction: "in", kind: "refund", reverses: "rrn:555555555555", ref: "reversal:555555555555" });
  });
});

describe("parseText: credit card", () => {
  it("reads UPI on the card, both spend wordings and both refunds", () => {
    expect(entryOf(parseText("ICICI Bank Credit Card XX0000 debited for INR 50.00 on 28-Nov-26 for UPI-666666666666-A Cafe. To dispute call 1800XXXX/SMS BLOCK 0000"))).toMatchObject({
      account: "credit",
      kind: "upi",
      party: "A Cafe",
      ref: "rrn:666666666666",
    });
    expect(entryOf(parseText("Rs 27,044.00 spent on ICICI Bank Card XX0000 on 01-Aug-26 at A STORE. Avl Lmt: Rs 9,999.00. To dispute, call 1800XXXX"))).toMatchObject({
      account: "credit",
      kind: "card",
      paise: 2_704_400,
      party: "A STORE",
    });
    expect(entryOf(parseText("INR 9,540.60 spent using ICICI Bank Card XX0000 on 06-Nov-26 on AStore. Avl Limit: INR 9,999.00. If not you, call 1800XXXX"))).toMatchObject({
      party: "AStore",
    });
    expect(entryOf(parseText("Reversal of Rs 638.24 credited to ICICI Bank Credit Card XX0000 on 04-AUG-26. Revised total due Rs 0, minimum due Rs .00"))).toMatchObject({
      account: "credit",
      direction: "in",
      kind: "refund",
    });
    expect(entryOf(parseText("UPI-777777777777-A SHOP refund of Rs 655.94 credited to your ICICI Bank Credit Card XX0000 on 21-SEP-26."))).toMatchObject({ party: "A SHOP" });
    expect(entryOf(parseText("Online Refund For UPI Ecom Trxn refund of Rs 351.00 credited to your ICICI Bank Credit Card XX0000 on 02-NOV-26."))).toMatchObject({
      party: "Online refund",
    });
  });
});

describe("parseText: payments coming up", () => {
  it("reads every 'to be debited' wording", () => {
    const cases: [string, string, number, string][] = [
      ["ICICI Bank SAVINGS Account XX000 will be debited for Rs 139.00 on 30-Nov-26 towards Autopay for A MUSIC APP, UPI Mandate, Unique Mandate Number abc@okaxis", "2026-11-30", 13_900, "A MUSIC APP"],
      ["ICICI Bank SAVINGS Account XX000 will be debited for Rs 75.00 on 05-May-26 towards Autopay for AN APP, Create Mandate, Unique Mandate Number abc@okicici", "2026-05-05", 7_500, "AN APP"],
      ["Your account will be debited with Rs 89.00 on 21-Nov-25 towards An App for AutoPay UPI Mandate, RRN 222222222222-ICICI Bank.", "2025-11-21", 8_900, "An App"],
      ["Payment of INR 75.00 towards Merchant An App Store Limited to be debited from ICICI Bank Debit Card 0000, as per Standing Instruction Abc123Def4, is due by 02/12/2026.", "2026-12-02", 7_500, "An App Store Limited"],
      ["Dear Customer, your payment of Rs 499 for AN APP LTD to be debited from your ICICI Bank Debit Card XX0000, as per Standing Instructions Abc123Def4, is due by 8/3/2026.", "2026-03-08", 49_900, "AN APP LTD"],
      ["Dear Customer, your payment of INR 1999.00 for An App to be debited from your ICICI Bank Debit Card 0000, as per Standing Instructions Abc123Def4, is due by 29/11/2025.", "2025-11-29", 199_900, "An App"],
      ["VIL bill of Rs 533.52 for 9XXXXXXXXX is due on 06-11-2026. To pay, visit icici.co/x . Ignore if paid-ICICI Bank.", "2026-11-06", 53_352, "VIL"],
      ["A POWER CO bill of Rs 5277.0 for N0000000000 is due on 2025-08-25. To pay via ICICI Bank, visit icici.co/x.", "2025-08-25", 527_700, "A POWER CO"],
      ["EMI of Rs 3206 for ICICI Bank Consumer Finance Loan XX0000 is due on 03-May-26. Please maintain sufficient funds", "2026-05-03", 320_600, "Loan EMI"],
    ];
    for (const [text, due, paise, party] of cases) expect(parseText(text)).toEqual({ type: "upcoming", due, paise, party });
  });
});

describe("parseText: subscriptions", () => {
  it("reads a standing instruction starting, in rupees or dollars, with or without an end", () => {
    expect(
      parseText(
        "We have activated Standing Instruction on ICICI Bank Debit Card 0000. Merchant: An App, Maximum Amount: INR 15000.00, Frequency: annual, Start Date: 09/12/2026, End Date: 09/12/2046, Mandate ID: Abc123Def4. To manage",
      ),
    ).toEqual({ type: "subscription", party: "An App", currency: "INR", max: 1_500_000, frequency: "yearly", starts: "2026-12-09", ends: "2046-12-09", ref: "si:Abc123Def4" });
    expect(
      parseText(
        "Dear Customer, we have activated Standing Instructions on your ICICI Bank Debit Card 0000. Merchant: An AI Lab, Maximum Amount: USD 150.00, Frequency: As Presented, Start Date: 28/03/2026, End Date: Until Cancelled, Mandate ID: Abc123Def4.",
      ),
    ).toMatchObject({ currency: "USD", max: 15_000, frequency: "as presented", ends: null });
  });

  it("reads a UPI mandate starting and being revoked, known by its merchant", () => {
    expect(
      parseText("Your AutoPay mandate with ASPRESENTED is successfully created towards A MUSIC APP from 30-Oct-26 to 27-Oct-36 for Rs 139.00, RRN 222222222222-ICICI Bank."),
    ).toMatchObject({ type: "subscription", frequency: "as presented", max: 13_900, ref: "mandate:A MUSIC APP" });
    expect(parseText("Your AutoPay mandate with YEARLY is successfully created towards A Course Site from 07-Mar-26 to 11-Mar-45 for Rs 7499.00, RRN 2-ICICI Bank.")).toMatchObject({
      frequency: "yearly",
    });
    expect(parseText("Dear Customer, your AutoPay mandate is successfully revoked towards A Music App for Rs 79.00, RRN 222222222222-ICICI Bank.")).toEqual({
      type: "subscriptionEnd",
      party: "A Music App",
      ref: "mandate:A MUSIC APP",
    });
  });

  it("reads a standing instruction cancelled or paused", () => {
    expect(parseText("As per your request, Standing Instruction Abc123Def4 on ICICI Bank Debit Card 0000 has been cancelled. Merchant: A STREAMER, Maximum Amount: INR 2000.00")).toEqual({
      type: "subscriptionEnd",
      party: "A STREAMER",
      ref: "si:Abc123Def4",
    });
    expect(parseText("Post your authentication, Standing Instruction Abc123Def4 for Merchant AReader on ICICI Bank Debit Card 0000 has been paused. Maximum Amount")).toMatchObject({
      type: "subscriptionEnd",
      party: "AReader",
    });
  });
});

describe("parseText: notices and new wordings", () => {
  it("logs nothing for OTPs, requests, declines and service messages", () => {
    const notices = [
      "123456 is One-Time Password for INR 1629.00 transaction towards A Shop using ICICI Bank Debit Card XX0000. OTPs are SECRET.",
      "Dear Customer, A Store has requested money from you on your ICICI Bank app. By approving the request, Rs 5199.00 will be debited from your account.",
      "Txn of INR 23309.66 was declined as domestic/international transactions are disabled on your ICICI Bank Debit Card XX0000.",
      "Payment of INR 199.00 towards Merchant A Shop for Standing Instruction Abc123Def4 on ICICI Bank Debit Card 0000 could not be processed.",
      "Monthly Average Balance in ICICI Bank Savings Account XX0000 for Oct 2026 as on Oct 18, 2026 is Rs 1746.76 against requirement of Rs 50000.",
      "ICICI Bank Credit Card XX0000 payment Rs 19,538.23 overdue. Authorised Partner may contact. Ignore if paid",
      "From 07-Jan-27, SMS alerts for Electronic Banking transactions of Rs 500 and below will be discontinued.",
    ];
    for (const t of notices) expect(parseText(t)).toEqual({ type: "notice" });
  });

  it("gives null for a wording it hasn't seen, so the Mac can keep it", () => {
    expect(parseText("ICICI Bank Acct XX000 has been debited by Rs 99.00 in a way never seen before")).toBeNull();
  });
});

describe("parseEmail", () => {
  const debitCard =
    "Dear Customer, Greetings from ICICI Bank. A purchase of Rs. 1,999.00 has been made using your Debit Card linked to ICICI Bank Account XX000 on 14-Nov-26. Info: VSI*APPLESERVIC. The Available Balance in your account is Rs. 9,999.00.";

  it("reads a debit card purchase", () => {
    expect(entryOf(parseEmail("Transaction alert for your ICICI Bank debit card", debitCard))).toMatchObject({
      kind: "standing",
      date: "2026-11-14",
      paise: 199_900,
      party: "VSI*APPLESERVIC",
    });
  });

  it("reads credit card use, by UPI or by card", () => {
    const body = (info: string) =>
      `Dear Customer, Your ICICI Bank Credit Card XX0000 has been used for a transaction of INR 675.00 on Nov 20, 2026 at 05:59:57. Info: ${info}. The Available Credit Limit on your card is INR 9,999.00`;
    expect(entryOf(parseEmail("Transaction alert for your ICICI Bank Credit Card", body("UPI-888888888888-A Shop")))).toMatchObject({
      account: "credit",
      kind: "upi",
      ref: "rrn:888888888888",
      party: "A Shop",
    });
    expect(entryOf(parseEmail("Transaction alert for your ICICI Bank Credit Card", body("A STORE")))).toMatchObject({ kind: "card", party: "A STORE" });
  });

  it("reads iMobile's UPI, IMPS and NEFT payments", () => {
    expect(
      entryOf(
        parseEmail(
          "Alert for transaction through ICICI Bank iMobile",
          "Dear Customer, You have successfully made a UPI payment of ₹ 630.0 using the iMobile app to A FRIEND . The payment was initiated from your ICICI bank account XXXXXXXX0000 through transaction ID 999999999999 on Aug 07, 2025 at 11:06 PM .",
        ),
      ),
    ).toMatchObject({ kind: "upi", paise: 63_000, party: "A FRIEND", ref: "rrn:999999999999", date: "2025-08-07" });
    const transfer = (rail: string, id: string) =>
      `Dear Customer, You have made an online ${rail} payment of Rs 10,000.00 towards A PARENT on Jul 22, 2025 at 04:16 p.m. from your ICICI Bank Savings Account XXXX0000. The Transaction ID is ${id}. If you have not`;
    expect(entryOf(parseEmail("Alert for transaction through ICICI Bank iMobile.", transfer("IMPS", "999999999999")))).toMatchObject({ kind: "transfer", ref: "rrn:999999999999" });
    expect(entryOf(parseEmail("Alert for transaction through ICICI Bank iMobile.", transfer("NEFT", "ICICN00000000000")))).toMatchObject({ ref: "neft:ICICN00000000000" });
  });

  it("reads standing instructions, card bills, deposits and interest", () => {
    expect(
      parseEmail(
        "Transaction Success notification for Standing Instruction",
        "We have successfully processed your payment of INR 195.00 towards An App Store Limited, with Standing Instruction Abc123Def4, on 20/11/2026, through your ICICI Bank Debit Card 0000.",
      ),
    ).toMatchObject({ type: "confirm", kind: "standing", date: "2026-11-20", paise: 19_500 });
    expect(
      parseEmail("Transaction success notification", "Dear Customer, We have successfully processed your payment of Rs 499 towards AN APP LTD, with Standing Instruction Abc123Def4, on 2 September 2025, through your ICICI Bank Debit Card XX0000."),
    ).toMatchObject({ type: "confirm", date: "2025-09-02" });
    expect(
      parseEmail("Payment received on your ICICI Bank Credit Card.", "Dear Customer, Nov 25,2026 Greetings from ICICI Bank! We have received payment of INR 18,947.64 on your ICICI Bank Credit Card account 0000 XXXX XXXX 0000 on 25-Nov-2026. Looking forward"),
    ).toMatchObject({ type: "confirm", kind: "emi", date: "2026-11-25" });
    expect(entryOf(parseEmail("ICICI Bank Insta Banking Transaction Alert", "Dear Customer, A cash deposit of Rs. 50000 has been done in your Account XX0000 on 13-10-2025. Transaction reference number - MCDA0000."))).toMatchObject({
      kind: "deposit",
      date: "2025-10-13",
      paise: 5_000_000,
    });
    expect(
      entryOf(parseEmail("Transaction alert for your ICICI Bank account", "Dear Customer, Your ICICI Bank Account XX000 has been credited with INR 1894 on 30-Sep-25. Info: XX000:Int.Pd:30-06-2025 to 29-09-2025. NEVER SHARE")),
    ).toMatchObject({ kind: "interest", paise: 189_400 });
  });

  it("reads standing instructions starting, coming up and cancelled", () => {
    expect(
      parseEmail(
        "Successful registration of Standing Instructions",
        "We have successfully registered the Standing Instruction on your ICICI Bank Debit Card 0000 as per the following details: Merchant Name: An App Store Limited Maximum Amount: INR. 1999.00 Frequency: As Presented Start Date: 14/11/2026 End Date: 01/11/2036 Mandate ID: Abc123Def4 Click here",
      ),
    ).toMatchObject({ type: "subscription", max: 199_900, frequency: "as presented", ref: "si:Abc123Def4" });
    expect(
      parseEmail("Upcoming payment notification: Standing Instructions", "Your payment of INR 195.00 towards An App Store Limited through Standing Instruction Abc123Def4 is due on 20/11/2026 and will be debited from your ICICI Bank Debit Card 0000."),
    ).toEqual({ type: "upcoming", due: "2026-11-20", paise: 19_500, party: "An App Store Limited" });
    expect(
      parseEmail("Cancellation of Standing Instructions", "The Standing Instruction on your ICICI Bank Debit Card 0000 has been successfully cancelled. Merchant Name: A STREAMER Maximum Amount: INR 699.00 Frequency: As Presented Start Date: 22/10/2026 Mandate ID: Abc123Def4 Click"),
    ).toEqual({ type: "subscriptionEnd", party: "A STREAMER", ref: "si:Abc123Def4" });
  });

  it("logs nothing for news and offers, and gives null for a money email it can't read", () => {
    expect(parseEmail("Send money without logging in– Use UPI on iMobile", "Pay anyone with UPI")).toEqual({ type: "notice" });
    expect(parseEmail("ICICI Bank Statement from November 01, 2026 to November 30, 2026", "Your statement is attached")).toEqual({ type: "notice" });
    expect(parseEmail("Discontinuation of SMS alerts for transactions of ₹500 and below", "Dear Customer, Please note")).toEqual({ type: "notice" });
    expect(parseEmail("Transaction alert for your ICICI Bank account", "A wording never seen before")).toBeNull();
  });
});

describe("parseStatementRow", () => {
  const row = (remarks: string, withdrawal = "100.00", deposit = "") => parseStatementRow({ date: "25.06.2026", remarks, withdrawal, deposit });

  it("reads UPI rows with the same reference the text carries", () => {
    expect(row("A SHOP UPI/A SHOP/ashop@ybl/UPI/YES BANK L/111111111111/ICI0000/")).toEqual({
      account: "savings",
      direction: "out",
      kind: "upi",
      date: "2026-06-25",
      paise: 10_000,
      party: "A SHOP",
      ref: "rrn:111111111111",
    });
    expect(row("An App UPI/An App/app@axis/MandateExe/AXIS BANK/111111111111/AXI0000/")).toMatchObject({ kind: "autopay" });
    expect(row("A FRIEND UPI/A FRIEND/friend@okaxis/Payment fr/HDFC BANK/111111111111/AXL0000", "", "500.00")).toMatchObject({ direction: "in", kind: "upi" });
    expect(row("A SHOP UPI/A SHOP/shop@hdfc/Refund/HDFC BANK/111111111111/X/", "", "50.00")).toMatchObject({ kind: "refund" });
  });

  it("reads card rows by their code", () => {
    expect(row("VISA trxn VIN/A SHOP MARK/111111111111/222222222222/")).toMatchObject({ kind: "card", party: "VIN*A SHOP MARK", ref: null });
    expect(row("VISA trxn VSI/AN APP/111111111111/222222222222//TCS Rs0.00")).toMatchObject({ kind: "standing", party: "VSI*AN APP" });
    expect(row("VISA trxn VSI/PAYMNT RVSL/AN APP/111111111111/222222222222/", "", "100.00")).toMatchObject({ kind: "refund", direction: "in" });
  });

  it("reads bills, EMIs, transfers, cash and interest", () => {
    expect(row("A Telco BIL/BPAY/0000ABCDE/BBPS/A Telco/000000")).toMatchObject({ kind: "bill", party: "A Telco" });
    expect(row("Self BIL/INFT/ABC0000000/CC BillPay-0000/Self")).toMatchObject({ kind: "emi", party: "Credit card bill" });
    expect(row("Bil Payment BIL/Consumer Loans XX00000 EMI")).toMatchObject({ kind: "emi", party: "Loan EMI" });
    expect(row("A PARENT NEFT-ABCD0000000000-A PARENT- ATTNNEFTNEFT-000- ABCD0000", "", "100.00")).toMatchObject({
      kind: "transfer",
      party: "A PARENT",
      ref: "neft:ABCD0000000000",
    });
    expect(row("Credit trxn BY CASH -A BRANCH SELF", "", "100.00")).toMatchObject({ kind: "deposit" });
    expect(row("Credit trxn CAM/00000OAR/CASH DEP-Other/25-11-26/0000", "", "100.00")).toMatchObject({ kind: "deposit" });
    expect(row("Credit trxn 000000000000:Int.Pd:30-03-2026 to 29-06-2026", "", "541.00")).toMatchObject({ kind: "interest" });
    expect(row("Credit trxn CMS/VISA REF AN APP", "", "5.00")).toMatchObject({ kind: "refund", party: "AN APP" });
  });

  it("reads the charges no text ever reports", () => {
    expect(row("Debit trxn POSDEC CHG/18-06-2026/0000+GST", "29.50")).toMatchObject({ kind: "charge", party: "Declined payment fee", paise: 2_950 });
    expect(row("Debit trxn MABchgs-Aug26+GST", "206.71")).toMatchObject({ party: "Low balance fee" });
    expect(row("Debit trxn CashDep Chgs 01-31OCT26+GST", "118.00")).toMatchObject({ party: "Cash deposit fee" });
  });

  it("gives null for remarks it hasn't seen", () => {
    expect(row("Something new/000")).toBeNull();
  });
});

describe("entryKey", () => {
  it("is the reference when there is one", () => {
    const text = entryOf(parseText("ICICI Bank Credit Card XX0000 debited for INR 50.00 on 28-Nov-26 for UPI-666666666666-A Cafe. To dispute call 1800XXXX"));
    const email = entryOf(
      parseEmail(
        "Transaction alert for your ICICI Bank Credit Card",
        "Your ICICI Bank Credit Card XX0000 has been used for a transaction of INR 50.00 on Nov 28, 2026 at 10:00:00. Info: UPI-666666666666-A Cafe. The Available Credit Limit",
      ),
    );
    expect(entryKey(text)).toBe("rrn:666666666666");
    expect(entryKey(email)).toBe(entryKey(text));
  });

  it("matches a text and an email that cut the merchant at different lengths", () => {
    const text = entryOf(parseText("Rs. 1,999.00 debited from ICICI Bank Acc XX000 on 14-Nov-26 VSI*APPLESERV . Bal Rs. 9,999.00. If not you call"));
    const email = entryOf(
      parseEmail(
        "Transaction alert for your ICICI Bank debit card",
        "A purchase of Rs. 1,999.00 has been made using your Debit Card linked to ICICI Bank Account XX000 on 14-Nov-26. Info: VSI*APPLESERVIC. The Available Balance",
      ),
    );
    expect(entryKey(email)).toBe(entryKey(text));
  });

  it("keeps two purchases apart when the amount or the merchant differs", () => {
    const a = entryOf(parseText("Rs. 40.00 debited from ICICI Bank Acc XX000 on 14-Nov-26 VIN*A CAFE . Bal Rs. 9,999.00."));
    const b = entryOf(parseText("Rs. 40.00 debited from ICICI Bank Acc XX000 on 14-Nov-26 VIN*A BAKERY . Bal Rs. 9,999.00."));
    const c = entryOf(parseText("Rs. 41.00 debited from ICICI Bank Acc XX000 on 14-Nov-26 VIN*A CAFE . Bal Rs. 9,999.00."));
    expect(new Set([entryKey(a), entryKey(b), entryKey(c)]).size).toBe(3);
  });
});
