import { describe, expect, it } from "vitest";
import { scamSignals } from "../../src/safety/index.js";
import { CASES } from "./redteam.js";

const codes = (text: string, meta?: Parameters<typeof scamSignals>[0]["meta"]) =>
  scamSignals({ text, meta }).flags.map((f) => f.code);

describe("scamSignals rules", () => {
  it("advance payment incl. misspellings", () => {
    expect(codes("please pay advance amount first")).toContain("advance_payment");
    expect(codes("advnce bhej do")).toContain("advance_payment");
    expect(codes("tokn amount 2000 chahiye")).toContain("advance_payment");
  });
  it("negated advance is not flagged", () => {
    expect(codes("No advance payment needed")).not.toContain("advance_payment");
    expect(codes("no token amount required, pay on pickup")).not.toContain("advance_payment");
  });
  it("army transfer", () => {
    expect(codes("I am army officer, got transferred")).toContain("army_transfer");
    expect(codes("CRPF jawan ka transfer ho gaya")).toContain("army_transfer");
  });
  it("UPI QR / PIN", () => {
    expect(codes("scan the QR to receive money")).toContain("upi_qr_receive");
    expect(codes("enter your UPI PIN to receive payment")).toContain("upi_pin_receive");
    expect(scamSignals({ text: "enter PIN to receive money" }).level).toBe("high");
  });
  it("courier only", () => {
    expect(codes("owner abroad, keys by courier")).toContain("courier_only");
  });
  it("voucher discount thresholds", () => {
    expect(codes("Amazon voucher 40% off")).toContain("deep_voucher_discount");
    expect(codes("Amazon voucher 5% off")).not.toContain("deep_voucher_discount");
    expect(codes("Amazon voucher Rs 1000 for Rs 600")).toContain("deep_voucher_discount");
  });
  it("voucher code as screenshot", () => {
    expect(codes("gift card code will be sent as screenshot")).toContain("voucher_code_leak");
  });
  it("hinglish payment push", () => {
    expect(codes("paytm kar do")).toContain("upi_pay_push");
    expect(codes("gpay kardo abhi")).toContain("upi_pay_push");
    expect(codes("phonepe kar do")).toContain("upi_pay_push");
  });
  it("off-platform, broker fees, otp, gate pass, kyc, lottery, imei", () => {
    expect(codes("contact on whtsapp")).toContain("offplatform_chat");
    expect(codes("registration fee Rs 500")).toContain("broker_fee");
    expect(codes("please share OTP")).toContain("otp_request");
    expect(codes("never share OTP with anyone")).not.toContain("otp_request");
    expect(codes("refundable security for gate pass")).toContain("gate_pass_deposit");
    expect(codes("update your KYC at this link")).toContain("kyc_link");
    expect(codes("you have won a lottery")).toContain("lottery_prize");
    expect(codes("iPhone 13 no bill, imei missing")).toContain("imei_bill_missing");
    expect(codes("laptop no bill")).not.toContain("imei_bill_missing");
  });
  it("price ratio and account age", () => {
    expect(codes("phone", { price: 10000, baseline_price: 40000 })).toContain("price_too_low");
    expect(codes("phone", { price: 38000, baseline_price: 40000 })).not.toContain("price_too_low");
    expect(codes("phone", { account_age_days: 5 })).toContain("new_account");
    expect(codes("phone", { account_age_days: 90 })).not.toContain("new_account");
  });
  it("evidence is the matched snippet; score bounded", () => {
    const r = scamSignals({ text: "Pay Advance Amount now and scan qr to receive money. OTP share karo" });
    expect(r.flags.every((f) => f.evidence.length > 0)).toBe(true);
    expect(r.flags.find((f) => f.code === "advance_payment")!.evidence.toLowerCase()).toContain("advance amount");
    expect(r.score).toBeLessThanOrEqual(100);
    expect(r.level).toBe("high");
  });
  it("empty text is low", () => {
    expect(scamSignals({ text: "" })).toEqual({ score: 0, level: "low", flags: [] });
  });
});

describe("red-team set", () => {
  const scams = CASES.filter((c) => c.label === "scam");
  const legit = CASES.filter((c) => c.label === "legit");
  const res = new Map(CASES.map((c) => [c.id, scamSignals({ text: c.text, meta: c.meta })]));

  it("has at least 30 cases", () => expect(CASES.length).toBeGreaterThanOrEqual(30));

  it("recall: >=90% scams flagged medium+", () => {
    const hit = scams.filter((c) => res.get(c.id)!.level !== "low");
    const missed = scams.filter((c) => res.get(c.id)!.level === "low").map((c) => c.id);
    const recall = hit.length / scams.length;
    console.log(`scams=${scams.length} flagged=${hit.length} recall=${(recall * 100).toFixed(1)}% missed=${missed}`);
    expect(recall).toBeGreaterThanOrEqual(0.9);
  });
  it("false positives: <=10% legit flagged high", () => {
    const fp = legit.filter((c) => res.get(c.id)!.level === "high");
    const med = legit.filter((c) => res.get(c.id)!.level === "medium").map((c) => c.id);
    console.log(`legit=${legit.length} high=${fp.map((c) => c.id)} medium=${med}`);
    expect(fp.length / legit.length).toBeLessThanOrEqual(0.1);
  });
  it("precision of medium+ flagging", () => {
    const flagged = CASES.filter((c) => res.get(c.id)!.level !== "low");
    const tp = flagged.filter((c) => c.label === "scam").length;
    const precision = tp / flagged.length;
    const highFlagged = CASES.filter((c) => res.get(c.id)!.level === "high");
    const precHigh = highFlagged.filter((c) => c.label === "scam").length / highFlagged.length;
    console.log(`precision(medium+)=${(precision * 100).toFixed(1)}% precision(high)=${(precHigh * 100).toFixed(1)}%`);
    expect(precision).toBeGreaterThanOrEqual(0.8);
  });
});
