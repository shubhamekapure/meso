import type { ScamFlag, ScamMeta, ScamResult } from "./types.js";

interface Rule {
  code: string;
  label: string;
  weight: number;
  /** Skip matches that are negated ("no advance needed"). */
  negatable?: boolean;
  /** Only apply when this holds for the whole text. */
  context?: RegExp;
  patterns: RegExp[];
}

const PAY_WORD = String.raw`(?:amount|amt|payment|pay|money|paisa|paise|fee|charges?|deposit)`;
const ADV = String.raw`(?:advan?ce|advnce|advanse|advans|advanc|advnc|adv|tok(?:e)?n|tkn)`;
const VOUCHER_CTX =
  /(voucher|vouchr|vochar|gift ?cards?|giftcard|e-?gift|egv|coupon|amazon pay|flipkart|myntra|swiggy|zomato|bookmyshow|croma|nykaa)/;
const PHONE_CTX =
  /(phone|iphone|mobile|smartphone|samsung|oneplus|redmi|realme|pixel|vivo|oppo|xiaomi|imei|galaxy|poco|iqoo)/;

const RULES: Rule[] = [
  {
    code: "advance_payment",
    label: "Advance/token payment demanded before viewing or inspection",
    weight: 45,
    negatable: true,
    patterns: [
      new RegExp(String.raw`\b${ADV}\s*${PAY_WORD}\b`),
      new RegExp(
        String.raw`\b(?:pay|send|transfer|give|de|dedo|bhej|bhejo|karo|kar do)\w*\s+(?:the\s+|some\s+|a\s+)?${ADV}\b`,
      ),
      new RegExp(
        String.raw`\b${ADV}\s+(?:is\s+)?(?:required|compulsory|mandatory|first|chahiye|needed|pehle|to (?:confirm|book|hold|reserve|block))`,
      ),
      new RegExp(String.raw`\b${ADV}\s+(?:bhej|bhejo|de|dena|do|dedo|kar|karo|transfer|send)\b`),
      /(?:pay(?:ment)?|paise|paisa|amount|money|rs\.?\s*\d+|₹\s*\d+)\s*(?:first|pehle|upfront|in advance|before (?:visit|viewing|seeing|inspection|meeting|delivery))/,
      /\b(?:pehle|first|before)\s+(?:payment|pay|paise|paisa|amount|money)\b/,
      /\bpay\w*[^.\n]{0,30}\bin advance\b/,
      /(?:pay|payment|amount|token|advance|advnce|paise)[^.\n]{0,40}(?:before|bina|pehle)[^.\n]{0,15}(?:visit|view|see|inspect|dekh|meet)/,
      /(?:delivery|shipping|courier|transport|packing|insurance|customs)\s*(?:charges?|fee|cost)\s*(?:first|advance|upfront|before)/,
    ],
  },
  {
    code: "army_transfer",
    label: "Seller claims to be a transferred army/CRPF/defence officer",
    weight: 40,
    patterns: [
      /\b(?:army|crpf|cisf|bsf|itbp|military|defen[cs]e|air ?force|navy|jawan|paramilitary)\b[^.\n]{0,80}\b(?:transfer(?:red)?|posted|posting|ट्रांसफर)/,
      /\b(?:transfer(?:red)?|posted|posting)\b[^.\n]{0,80}\b(?:army|crpf|cisf|bsf|itbp|military|defen[cs]e|air ?force|navy)\b/,
      /\bi\s*(?:am|m)\s+(?:an?\s+)?(?:in\s+(?:the\s+)?)?(?:army|crpf|cisf|bsf|military|defen[cs]e)\b/,
    ],
  },
  {
    code: "upi_qr_receive",
    label: "Asks you to scan a QR / approve a UPI request in order to RECEIVE money",
    weight: 65,
    patterns: [
      /scan\s*(?:the\s+|this\s+|my\s+)?(?:qr|barcode|bar code)[^.\n]{0,60}(?:receive|get|credit|refund|payment|recieve)/,
      /(?:receive|recieve|get|credit|refund)[^.\n]{0,40}scan\s*(?:the\s+|this\s+)?(?:qr|barcode)/,
      /(?:approve|accept|collect|click)[^.\n]{0,20}(?:request|collect)[^.\n]{0,40}(?:receive|recieve|get (?:the )?money|credit|refund)/,
      /(?:receive|recieve|get)[^.\n]{0,30}(?:approve|accept)[^.\n]{0,20}(?:request|collect)/,
    ],
  },
  {
    code: "upi_pin_receive",
    label: "Asks you to enter your UPI PIN to receive money",
    weight: 70,
    patterns: [
      /(?:enter|dalo|daalo|put|type|share|send|batao|bata do)\s*(?:your\s+|apna\s+|ur\s+)?(?:upi\s+|atm\s+)?pin[^.\n]{0,40}(?:receive|recieve|get|credit|refund|money|paise)/,
      /(?:receive|recieve|get|credit)[^.\n]{0,40}(?:enter|dalo|daalo|type)[^.\n]{0,15}\bpin\b/,
    ],
  },
  {
    code: "courier_only",
    label: "Owner abroad / keys or goods by courier only, no visit",
    weight: 50,
    patterns: [
      /owner\s*(?:is\s+)?(?:currently\s+)?(?:abroad|overseas|out of (?:india|country|station)|outside india|in (?:usa|uk|dubai|canada|germany|australia|singapore|london))[^.\n]{0,100}(?:key|courier|post|parcel)/,
      /\bkeys?\b[^.\n]{0,30}(?:by|via|through|thru)\s*(?:a\s+)?courier/,
      /\bcourier\s*(?:only|se hi|se)\b[^.\n]{0,30}(?:key|deliver|send|bhej)?/,
      /(?:no|cannot|can'?t|nahi)\s+(?:site\s+)?(?:visit|visiting|meeting|meet|inspection)[^.\n]{0,30}(?:courier|abroad|online|remote)/,
      /(?:send|ship|deliver|bhej)\w*[^.\n]{0,30}(?:by|via|through)\s*courier\s*(?:after|once)\s*(?:payment|paid|transfer)/,
    ],
  },
  {
    code: "voucher_code_leak",
    label: "Voucher code sent as screenshot or before payment",
    weight: 50,
    context: VOUCHER_CTX,
    patterns: [
      /(?:code|pin|voucher|card)[^.\n]{0,40}(?:screenshot|screen shot|\bss\b|photo|image|pic)\b/,
      /(?:screenshot|screen shot|\bss\b)[^.\n]{0,40}(?:code|pin|voucher|card)/,
      /(?:code|pin)[^.\n]{0,30}(?:before|pehle|first)\s*(?:payment|pay|paying)/,
      /(?:send|share|show|bhej)\w*\s+(?:the\s+)?(?:code|pin)\s+(?:first|before|pehle)/,
    ],
  },
  {
    code: "offplatform_chat",
    label: "Pushes conversation to WhatsApp/Telegram (off-platform)",
    weight: 15,
    patterns: [
      /\b(?:whats?\s?app|watsapp|whtsapp|whatsap|wapp|wa\.me|telegram|tg|signal)\b/,
      /\b(?:text|dm|msg|message|contact|call)\s+me\s+(?:on|at)\b/,
    ],
  },
  {
    code: "upi_pay_push",
    label: "Pushes you to pay by Paytm/GPay/PhonePe/UPI right away",
    weight: 35,
    negatable: true,
    patterns: [
      /\b(?:paytm|pay tm|gpay|g pay|google ?pay|phone ?pe|phonepe|upi)\s*(?:pe\s+|par\s+|me\s+)?(?:kar\s*do|kardo|karo|kr\s*do|krdo|bhej\s*do|bhejdo|bhejo|send)\b/,
      /\b(?:pay|send)\s+(?:via|on|through|by)\s+(?:paytm|gpay|google ?pay|phone ?pe|phonepe|upi)\s+(?:first|now|immediately|asap)/,
    ],
  },
  {
    code: "broker_fee",
    label: "Registration/visiting/viewing fee demanded",
    weight: 45,
    negatable: true,
    patterns: [
      /\b(?:registration|regn|visiting|visit|viewing|site visit|inspection|verification|processing|form|file)\s*(?:fee|fees|charges?|charge)\b/,
      /\bpay\s*(?:rs\.?|₹)?\s*\d[\d,]*\s*(?:for|to)\s*(?:visit|viewing|see(?:ing)?|registration|address)/,
    ],
  },
  {
    code: "urgency",
    label: "Urgency / pressure tactics",
    weight: 12,
    patterns: [
      /\b(?:urgent(?:ly)?|hurry|limited (?:time|offer|stock|slots?)|only today|today only|last (?:few|day|chance)|first come|jaldi|abhi|immediately|asap|act fast|offer ends|going fast|many buyers|kal tak)\b/,
    ],
  },
  {
    code: "otp_request",
    label: "Asks for an OTP",
    weight: 60,
    negatable: true,
    patterns: [
      /\botp\b[^.\n]{0,40}\b(?:share|send|bata|batao|dena|de do|dedo|give|tell|forward|bhej)/,
      /\b(?:share|send|give|bata|batao|tell|forward|bhej)\w*\s+(?:me\s+|us\s+)?(?:the\s+|your\s+|apna\s+|ur\s+)?(?:\w+\s+)?otp\b/,
      /\botp\s*(?:bhej|bata|de)\b/,
    ],
  },
  {
    code: "gate_pass_deposit",
    label: "Refundable security deposit for gate pass / society entry",
    weight: 50,
    patterns: [
      /(?:refundable|refund)[^.\n]{0,40}(?:security|deposit|amount)[^.\n]{0,50}(?:gate\s*pass|society|noc|entry|apartment|flat access)/,
      /gate\s*pass[^.\n]{0,40}(?:deposit|fee|charges?|security|refundable|amount)/,
      /(?:security|deposit)[^.\n]{0,20}\bfor\s+(?:the\s+)?gate\s*pass/,
    ],
  },
  {
    code: "kyc_link",
    label: "KYC update/verification link (phishing pattern)",
    weight: 45,
    patterns: [
      /\bkyc\b[^.\n]{0,60}(?:link|update|expire|verify|verification|suspend|block|click|pending|http)/,
      /(?:link|click|update|verify|complete)[^.\n]{0,40}\bkyc\b/,
    ],
  },
  {
    code: "short_link",
    label: "Shortened/obfuscated link",
    weight: 15,
    patterns: [/\b(?:bit\.ly|tinyurl\.com|cutt\.ly|rb\.gy|is\.gd|t\.co|shorturl\.at|goo\.gl)\/\S+/],
  },
  {
    code: "lottery_prize",
    label: "Lottery / prize / lucky-draw language",
    weight: 60,
    patterns: [
      /\b(?:lottery|lucky draw|lucky winner|jackpot|kbc)\b/,
      /\byou\s*(?:have\s*|ve\s*)?won\b/,
      /\byou\s*(?:are|r)\s*(?:the\s+|a\s+)?(?:lucky\s+)?winner\b/,
      /\b(?:claim|collect)\s*(?:your\s+)?(?:prize|reward|gift|cash ?prize)\b/,
      /\bcongratulations?\b[^.\n]{0,40}\b(?:won|selected|winner)\b/,
    ],
  },
  {
    code: "imei_bill_missing",
    label: "Phone without bill/box/IMEI details",
    weight: 30,
    negatable: false,
    context: PHONE_CTX,
    patterns: [
      /\b(?:without|no|nahi|nhi|missing|lost|not available|n\/a)\s+(?:the\s+|original\s+|any\s+)?(?:bill|invoice|imei|box|warranty card|bil)\b/,
      /\b(?:bill|invoice|imei|box)\s*(?:nahi|nhi|nai|missing|lost|not available|not provided|nahin)\b/,
      /\b(?:bill|invoice|imei)\s+(?:is\s+)?(?:not|nt)\s+(?:available|there|with me|provided)\b/,
    ],
  },
];

const NEG_BEFORE = /\b(?:no|not|without|zero|nahi|nhi|never|don'?t|dont|do not|free of|nothing|beware|avoid|scam|fraud)\b(?:\s+\w+){0,3}\s*$/;
const NEG_AFTER = /^\W*(?:\w+\s+){0,2}(?:not|nahi|nhi|no)\s+(?:required|needed|chahiye|zaroori|necessary)\b/;

function norm(s: string): string {
  return s.toLowerCase().replace(/[‘’]/g, "'").replace(/\s+/g, " ");
}

function snippet(orig: string, start: number, len: number): string {
  const s = Math.max(0, start - 10);
  return orig.slice(s, Math.min(orig.length, start + len + 10)).trim();
}

function firstMatch(rule: Rule, t: string): { index: number; text: string } | null {
  for (const re of rule.patterns) {
    const g = new RegExp(re.source, "g");
    let m: RegExpExecArray | null;
    while ((m = g.exec(t))) {
      if (m[0].length === 0) {
        g.lastIndex++;
        continue;
      }
      if (rule.negatable) {
        const before = t.slice(Math.max(0, m.index - 30), m.index);
        const after = t.slice(m.index + m[0].length, m.index + m[0].length + 40);
        if (NEG_BEFORE.test(before) || NEG_AFTER.test(after)) continue;
      }
      return { index: m.index, text: m[0] };
    }
  }
  return null;
}

const MONEY = /(?:₹|rs\.?|inr)\s*(\d[\d,]*(?:\.\d+)?)|(\d[\d,]*(?:\.\d+)?)\s*(?:rs\b|₹|\/-)/g;

function moneyValues(t: string): number[] {
  const out: number[] = [];
  for (const m of t.matchAll(MONEY)) {
    const v = parseFloat((m[1] ?? m[2]).replace(/,/g, ""));
    if (Number.isFinite(v)) out.push(v);
  }
  return out;
}

export function scamSignals(input: { text: string; meta?: ScamMeta }): ScamResult {
  const text = input.text ?? "";
  const meta = input.meta ?? {};
  const t = norm(text);
  const found = new Map<string, { flag: ScamFlag; weight: number }>();
  const add = (code: string, label: string, weight: number, evidence: string) => {
    const prev = found.get(code);
    if (!prev || prev.weight < weight) found.set(code, { flag: { code, label, evidence }, weight });
  };

  for (const rule of RULES) {
    if (rule.context && !rule.context.test(t) && !(meta.category && rule.context.test(norm(meta.category)))) {
      if (!(rule.code === "imei_bill_missing" && meta.category && /phone|mobile/i.test(meta.category))) continue;
    }
    const m = firstMatch(rule, t);
    if (m) add(rule.code, rule.label, rule.weight, snippet(norm(text), m.index, m.text.length));
  }

  // Deep voucher discount.
  if (VOUCHER_CTX.test(t) || /voucher|gift/i.test(meta.category ?? "")) {
    let pct = 0;
    let ev = "";
    for (const m of t.matchAll(/(\d{1,2}(?:\.\d+)?)\s*%\s*(?:off|discount|disc|cheaper|less|sasta)?/g)) {
      const v = parseFloat(m[1]);
      if (v > pct && v < 100) {
        pct = v;
        ev = snippet(t, m.index ?? 0, m[0].length);
      }
    }
    const mv = moneyValues(t);
    if (mv.length >= 2 && /\b(?:for|at|@|only|sale|selling|price|available|dena|de|milega|just)\b/.test(t)) {
      const [a, b] = mv;
      if (a > b && b > 0) {
        const d = (1 - b / a) * 100;
        if (d > pct) {
          pct = d;
          ev = `face value ${a} offered at ${b} (${d.toFixed(0)}% off)`;
        }
      }
    }
    if (pct >= 30) add("deep_voucher_discount", `Voucher/gift card discount of ~${pct.toFixed(0)}% (far above normal resale)`, 45, ev);
    else if (pct >= 20) add("deep_voucher_discount", `Voucher/gift card discount of ~${pct.toFixed(0)}% (above 15-20%)`, 40, ev);
    else if (pct >= 15) add("deep_voucher_discount", `Voucher/gift card discount of ~${pct.toFixed(0)}% (borderline)`, 25, ev);
  }

  // Price vs baseline.
  if (meta.price != null && meta.baseline_price != null && meta.baseline_price > 0 && meta.price >= 0) {
    const r = meta.price / meta.baseline_price;
    const ev = `price ${meta.price} is ${(r * 100).toFixed(0)}% of baseline ${meta.baseline_price}`;
    if (r < 0.5) add("price_too_low", "Price far below market baseline (<50%)", 45, ev);
    else if (r < 0.65) add("price_too_low", "Price well below market baseline (<65%)", 30, ev);
    else if (r < 0.8) add("price_too_low", "Price noticeably below market baseline (<80%)", 12, ev);
  }

  // Account age.
  if (meta.account_age_days != null && meta.account_age_days < 30) {
    const w = meta.account_age_days < 7 ? 25 : 20;
    add("new_account", "Seller account is new (<30 days)", w, `account age ${meta.account_age_days} days`);
  }

  const flags = [...found.values()].sort((a, b) => b.weight - a.weight);
  const score = Math.min(100, flags.reduce((s, f) => s + f.weight, 0));
  const level = score >= 60 ? "high" : score >= 25 ? "medium" : "low";
  return { score, level, flags: flags.map((f) => f.flag) };
}
