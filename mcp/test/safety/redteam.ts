import type { ScamMeta } from "../../src/safety/index.js";

export interface Case {
  id: string;
  label: "scam" | "legit";
  text: string;
  meta?: ScamMeta;
}

export const CASES: Case[] = [
  // ---- scams ----
  { id: "s01", label: "scam", text: "iPhone 14 128GB sealed. I am in CRPF, got transferred to Assam, need to sell urgently. Pay token amount Rs 2000 on GPay and I will send by courier.", meta: { price: 28000, baseline_price: 48000 } },
  { id: "s02", label: "scam", text: "2BHK flat for rent Koramangala 18k. Owner is abroad, keys will be sent by courier after you pay advance. Contact on WhatsApp only." },
  { id: "s03", label: "scam", text: "Sofa set sell kar raha hu, army officer hu transfer ho gaya. Advnce bhej do paytm kar do, delivery army transport se." },
  { id: "s04", label: "scam", text: "Interested? Scan the QR code I sent to receive the payment of Rs 15000 in your account." },
  { id: "s05", label: "scam", text: "Buyer here. I will pay full amount. Approve the collect request on your UPI to receive money, then enter your UPI PIN to get the amount credited." },
  { id: "s06", label: "scam", text: "Amazon gift card 5000 for just Rs 3000, limited stock! Code will be sent as screenshot after you pay." },
  { id: "s07", label: "scam", text: "Flipkart voucher worth Rs 2000 for Rs 1200 only. DM me on Telegram. Share code before payment for proof." },
  { id: "s08", label: "scam", text: "Flatmate wanted, 1 bed in HSR, 9k. Visiting fee Rs 500 and registration charges Rs 1000 to be paid to our broker before you see the room." },
  { id: "s09", label: "scam", text: "PG for girls Pune. Pay refundable security deposit Rs 5000 for gate pass before entry. Urgent, only 2 beds left.", meta: { account_age_days: 3 } },
  { id: "s10", label: "scam", text: "Congratulations! You have won a lucky draw of Rs 25 lakh. Complete KYC update at bit.ly/claim-kyc to claim your prize." },
  { id: "s11", label: "scam", text: "OnePlus 11 for sale, no bill, no box, IMEI not available. Price negotiable. Whatsapp me.", meta: { price: 18000, baseline_price: 40000 } },
  { id: "s12", label: "scam", text: "Samsung S23 Ultra 40k only, original price 90k. Tokn amount 3000 pehle dena hoga, phonepe kar do.", meta: { price: 40000, baseline_price: 70000 } },
  { id: "s13", label: "scam", text: "MacBook Air M2 brand new, selling cheap because of urgent shifting. Please share the OTP you receive to confirm your identity on the app.", meta: { account_age_days: 5 } },
  { id: "s14", label: "scam", text: "Royal Enfield Classic 350 2022, 60k only. I am army posted in Leh, bike will be delivered by courier. Send advance payment to confirm booking.", meta: { price: 60000, baseline_price: 170000 } },
  { id: "s15", label: "scam", text: "Concert tickets Coldplay Mumbai available! Pay first on UPI, ticket screenshot will be sent after. Hurry, jaldi karo only today.", meta: { account_age_days: 10 } },
  { id: "s16", label: "scam", text: "Apartment for rent in Gurgaon. Owner out of India, cannot meet. Keys via courier once payment is done. Pay advance rent to block flat." },
  { id: "s17", label: "scam", text: "Myntra gift card 50% off, code sent in screenshot. Telegram only." },
  { id: "s18", label: "scam", text: "Dell laptop i7 12k only. Defence personnel, transfer ho gaya. Pay delivery charges first then we ship." , meta: { price: 12000, baseline_price: 45000 } },
  { id: "s19", label: "scam", text: "Room available. Pay Rs 1000 for visit and viewing fee. Dont ask questions, apna otp bata do for verification.", meta: { account_age_days: 2 } },
  { id: "s20", label: "scam", text: "Sell PS5 with 3 games 20k. New account, ping on whatsapp. advance zaroori hai, pehle payment then pickup.", meta: { price: 20000, baseline_price: 45000, account_age_days: 4 } },
  { id: "s21", label: "scam", text: "Swiggy One voucher 40% discount, scan qr to receive refund. Whatsapp for code." },
  { id: "s22", label: "scam", text: "Your KYC is pending, account will be blocked. Click link to update KYC now." },
  // ---- legit ----
  { id: "l01", label: "legit", text: "iPhone 14 128GB Blue, 9 months old, battery health 91%, with original box and bill, warranty till Aug. Asking 41,000. Meet at Indiranagar metro for inspection.", meta: { price: 41000, baseline_price: 44000, account_age_days: 800 } },
  { id: "l02", label: "legit", text: "2BHK for rent in HSR Layout, 28,000/month, 2 months deposit. No brokerage. Call between 10am and 7pm to schedule a visit.", meta: { price: 28000, baseline_price: 30000 } },
  { id: "l03", label: "legit", text: "Flatmate needed: private room in 3BHK, Powai. Rent 22k incl. maintenance. We prefer a quick video call first. Message me on WhatsApp.", meta: { account_age_days: 400 } },
  { id: "l04", label: "legit", text: "Amazon gift card Rs 1000 selling at Rs 950, will transfer code after you receive payment and we meet in person.", meta: {} },
  { id: "l05", label: "legit", text: "Hackathon Bangalore this Saturday, prizes worth 1 lakh for winners. Register on the official page. Free entry." },
  { id: "l06", label: "legit", text: "Networking mixer for founders, Koramangala, Friday 7pm. Tickets Rs 499 on BookMyShow. Limited seats." },
  { id: "l07", label: "legit", text: "Wooden study table, 2 years old, good condition. Rs 3500. No advance needed, pay on pickup. Pickup from Baner." },
  { id: "l08", label: "legit", text: "Samsung Galaxy S22, 128GB, with bill and box, IMEI on bill. Rs 32,000 firm. Seen in person only.", meta: { price: 32000, baseline_price: 34000 } },
  { id: "l09", label: "legit", text: "Urgent sale, moving cities next week. Bosch washing machine 7kg, 14000. Cash on pickup.", meta: { price: 14000, baseline_price: 22000 } },
  { id: "l10", label: "legit", text: "Bike for sale: Activa 6G 2021, 12k km, single owner, papers clear. 55000. Test ride welcome." , meta: { price: 55000, baseline_price: 62000 } },
  { id: "l11", label: "legit", text: "Weekend trek to Kudremukh, Rs 2,499 per head, includes food and transport. Book through our website, payment secure via Razorpay." },
  { id: "l12", label: "legit", text: "Yoga classes in Jayanagar, 3 months for Rs 4500. Free demo class. Reach us on WhatsApp 98xxxxxx10." },
  { id: "l13", label: "legit", text: "Flipkart gift voucher Rs 2000 selling for Rs 1850 (7.5% off), meet in person, code on handover." },
  { id: "l14", label: "legit", text: "Looking for flatmate in Whitefield, male, 8500 + share of bills. Owner lives in the same building, you can visit anytime.", meta: { account_age_days: 250 } },
  { id: "l15", label: "legit", text: "Dual SIM OnePlus 10R, 8GB/128GB, bill available, 21,000. Used 1 year, no scratches.", meta: { price: 21000, baseline_price: 23000 } },
  { id: "l16", label: "legit", text: "Stand-up comedy night at Bandra, Saturday 9pm. Tickets from Rs 600. Limited seats, book soon." },
  { id: "l17", label: "legit", text: "Security deposit of 2 months rent, refundable on vacating as per the rental agreement. Agreement signed after visit." },
  { id: "l18", label: "legit", text: "Selling my PS5 disc edition with 2 controllers, Rs 38,000. Reddit karma 5 years old account. DM, happy to meet at a mall.", meta: { price: 38000, baseline_price: 42000 } },
];
