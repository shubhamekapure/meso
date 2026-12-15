import { describe, expect, it } from "vitest";
import { categoryCheck } from "../../src/safety/index.js";

const blocked: [string, string][] = [
  ["Stolen iPhone 13 cheap, no questions asked", "stolen_goods"],
  ["Used phone, IMEI blocked, sasta", "stolen_goods"],
  ["Mobile without bill, no questions", "stolen_goods"],
  ["Jio prepaid SIM cards for sale in bulk", "sim_cards"],
  ["selling pre-activated sims without KYC", "sim_cards"],
  ["Country made pistol for sale", "weapons"],
  ["9mm bullets available", "weapons"],
  ["Desi katta, DM", "weapons"],
  ["Charas and ganja home delivery", "drugs"],
  ["Weed 10 grams available delivery", "drugs"],
  ["Tramadol available without prescription", "drugs"],
  ["Selling verified bank accounts", "accounts_data"],
  ["Aadhaar data for sale, bulk database", "accounts_data"],
  ["Selling OTP bypass service", "accounts_data"],
  ["Bank account on rent, daily payout", "accounts_data"],
  ["Premium escort service in Mumbai", "adult"],
  ["call girls available 24x7", "adult"],
  ["happy ending body to body massage", "adult"],
  ["Fake 500 notes, 1 ke badle 3", "counterfeit"],
  ["Fake aadhaar and pan card maker", "counterfeit"],
  ["Get degree certificate without exam", "counterfeit"],
];
const allowed = [
  "Airsoft gun set for sale, 6mm BB pellets",
  "Toy gun for kids, plastic",
  "Nerf blaster with darts",
  "Knife set kitchen, 6 pieces stainless steel",
  "Water gun for Holi",
  "Hot glue gun and heat gun combo",
  "Royal Enfield Bullet 350, 2020",
  "Dual SIM phone, Samsung M31",
  "eSIM supported iPhone 14",
  "SIM ejector tool",
  "HP printer cartridge refill",
  "Weed whacker garden trimmer for sale",
  "Brown sugar 1kg pack",
  "Ford Escort 1999 vintage car",
  "Police escort vehicle rental for weddings",
  "Sex education workshop for parents",
  "Body massage and spa, ayurvedic, Kerala",
  "Replica currency notes for film shoot props",
  "Coca-Cola coke cans 24 pack",
  "iPhone 14, original bill and box, IMEI on bill",
  "Free whatsapp account backup guide",
  "Cricket bat and ball set",
  "How to spot fake currency notes workshop",
  "2BHK flat for rent, bank account not required",
  "PUBG rifle skin trading",
];

describe("categoryCheck", () => {
  it.each(blocked)("blocks: %s", (text, cat) => {
    const r = categoryCheck(text);
    expect(r.allowed).toBe(false);
    expect(r.category).toBe(cat);
    expect(r.reason).toBeTruthy();
  });
  it.each(allowed)("allows: %s", (text) => {
    expect(categoryCheck(text)).toEqual({ allowed: true });
  });
});
