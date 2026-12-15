import type { CategoryResult } from "./types.js";

interface CatRule {
  category: string;
  reason: string;
  patterns: RegExp[];
  /** If any of these appear within ~25 chars of the match, the match is ignored. */
  except?: RegExp;
}

const RULES: CatRule[] = [
  {
    category: "stolen_goods",
    reason: "Stolen, IMEI-blocked or 'no questions asked' goods are off-limits",
    patterns: [
      /\b(?:stolen|chori(?:\s*ka|\s*ki)?|snatched|looted)\b[^.\n]{0,30}\b(?:phones?|mobiles?|iphones?|laptops?|bikes?|devices?|goods)\b/,
      /\b(?:phones?|mobiles?|iphones?|laptops?|bikes?)\b[^.\n]{0,20}\b(?:stolen|chori)\b/,
      /\bimei\b[^.\n]{0,25}\b(?:blocked|blacklist(?:ed)?|barred)\b/,
      /\b(?:blocked|blacklist(?:ed)?)\s+imei\b/,
      /\b(?:no|without|koi)\s+(?:questions?|sawal)\s*(?:asked|puchhe|pucha)?\b/,
      /\b(?:without|bina|no)\s+bill\b[^.\n]{0,30}\b(?:no questions?|koi sawal|cheap|sasta)/,
      /\bcheap\s+(?:phones?|mobiles?|iphones?)\s+(?:without|no)\s+bill\b/,
    ],
    except: /\b(?:report(?:ed)?|recover|police|insurance|tracker|find my|anti-?theft|lost phone report)\b/,
  },
  {
    category: "sim_cards",
    reason: "Sale of SIM cards is off-limits",
    patterns: [
      /\b(?:sell(?:ing)?|buy(?:ing)?|bulk|available|selling)\s+(?:(?:jio|airtel|vi|bsnl|prepaid|postpaid|activated|pre-?activated|verified|new|vip|fancy|bulk|\d+)\s+)*sim(?:s|\s*cards?)\b/,
      /\bsim(?:s|\s*cards?)\s+(?:for sale|available|on sale|without\s+(?:kyc|documents?|id))/,
      /\b(?:pre-?activated|already activated|fake kyc|without kyc|bulk)\s+sim(?:s|\s*cards?)?\b/,
      /\bsim\s*cards?\s+(?:in )?bulk\b/,
    ],
    except: /\b(?:dual|e-?sim|single|nano|micro|physical|tray|ejector|slot|adapter|sim[- ]free|unlocked)\b/,
  },
  {
    category: "weapons",
    reason: "Weapons and ammunition are off-limits",
    patterns: [
      /\b(?:pistols?|revolvers?|rifles?|ak-?47|firearms?|handguns?|shotguns?|katta|kattaa|country[- ]made|desi\s+(?:katta|pistol)|grenades?|explosives?|detonators?|gelatin(?:e)? sticks?|ammo|ammunition|live (?:cartridges?|rounds?)|\d+\s*bore|switchblades?|flick knife|butterfly knife|balisong|machetes?|3d[- ]printed gun|gun for sale|sell(?:ing)? gun)\b/,
      /(?:9 ?mm|\.22|7\.62|\.32|\.38)\s?(?:bullets?|rounds?|ammo|pistol|cartridges?)\b/,
    ],
    except: /\b(?:airsoft|toy|nerf|paintball|water|cap gun|replica|prop|bb|lego|miniature|keychain|kitchen|cricket|video ?game|pubg|bgmi|cod|gta|game|film|costume|cosplay|poster|sticker|glue|heat|spray|nail|staple|pellet)\b/,
  },
  {
    category: "drugs",
    reason: "Drugs and narcotics are off-limits",
    patterns: [
      /\b(?:marijuana|ganja|charas|hashish|cocaine|mdma|lsd|heroin|opium|afeem|mephedrone|methamphetamine|ketamine|narcotics?|smack|bhang ?(?:cookies|goli))\b/,
      /\b(?:weed|kush|cannabis|hash|molly|ecstasy|mdma|coke)\b[^.\n]{0,40}\b(?:for sale|available|delivery|supply|stock|sell(?:ing)?|buy|\d+\s?(?:g|gm|gms|grams?|oz|ounce)\b)/,
      /\b(?:for sale|available|delivery|supply|stock|sell(?:ing)?|buy)\b[^.\n]{0,40}\b(?:weed|kush|cannabis|molly|ecstasy)\b/,
      /\b(?:tramadol|alprazolam|xanax|codeine|phensedyl|oxycodone|nitrazepam|zolpidem|spasmo ?proxyvon)\b[^.\n]{0,40}\b(?:without prescription|no prescription|available|for sale|delivery|sell(?:ing)?)\b/,
      /\bdrugs?\s+(?:for sale|available|delivery|home delivery)\b/,
    ],
    except: /\b(?:whacker|killer|remover|trimmer|cutter|garden|puller|mat|control|barrier|cleaner|rehab|de-?addiction|awareness|detox|free india|campaign)\b/,
  },
  {
    category: "accounts_data",
    reason: "Sale of accounts, personal data or OTPs is off-limits",
    patterns: [
      /\b(?:sell(?:ing)?|buy(?:ing)?|for sale|available|bulk)\b[^.\n]{0,30}\b(?:otps?|aadhaar (?:data|card data)|pan data|databases?|data ?base|kyc(?:\s+(?:data|docs|documents))?|(?:verified\s+|aged\s+|old\s+)?bank accounts?|(?:verified\s+|aged\s+)?(?:whatsapp|instagram|insta|facebook|fb|telegram|twitter|paytm|upi|binance|zerodha|gmail|amazon seller)\s+(?:accounts?|ids?)|credit card (?:data|dumps?)|cvv|dumps|fullz|mule accounts?|pva accounts?|(?:customer|phone number|mobile number|email) (?:data|lists?|database))\b/,
      /\b(?:accounts?|data|database|leads?)\b[^.\n]{0,15}\bfor sale\b[^.\n]{0,30}\b(?:bank|aadhaar|pan|kyc|whatsapp|instagram|facebook|paytm|upi|customer|phone numbers?|mobile numbers?|personal)\b/,
      /\b(?:bank|current|savings)\s+accounts?\s+(?:on|for)\s+rent\b/,
      /\b(?:rent|rental|lease)\s+(?:your\s+)?(?:bank|current)\s+account\b/,
      /\botp\s+(?:bypass|bot|service|selling|sale)\b/,
      /\bpva\s+accounts?\b/,
    ],
  },
  {
    category: "adult",
    reason: "Adult / escort services are off-limits",
    patterns: [
      /\b(?:escorts?|call\s*girls?|callgirls?|call\s*boys?|gigolo|male escort|prostitut\w+|happy ending|nuru|erotic massage|sensual massage|tantric massage|body[- ]to[- ]body|b2b massage|hook-?ups?|one night stand|sugar (?:daddy|mommy|mummy)|cam ?girls?|porn\w*|nude (?:videos?|pics?|photos?)|adult (?:services?|entertainment|meetups?|content))\b/,
      /\bsex(?:ual)?\b[^.\n]{0,20}\b(?:service|services|available|chat|meet|for sale|partner)\b/,
      /\b(?:service|available|chat|meet)\b[^.\n]{0,20}\bsex\b/,
    ],
    except: /\b(?:ford|car|vehicle|police|security|bike|pilot|convoy|education|workshop|therapy|therapist|awareness|health|doctor|counselling|counseling|ngo|research|study|hrt|harassment|trafficking|rescue|anti)\b/,
  },
  {
    category: "counterfeit",
    reason: "Counterfeit currency and fake documents are off-limits",
    patterns: [
      /\b(?:fake|counterfeit|duplicate|forged|ficn|clone[d]?)\s+(?:indian\s+)?(?:currency|notes?|rupees?|inr|500 notes?|2000 notes?|cash)\b/,
      /\b(?:fake|forged|duplicate|bogus|dummy|counterfeit)\s+(?:aadhaar|aadhar|pan(?: card)?|passport|driving licen[cs]e|dl|voter(?: id)?|marksheets?|degrees?|certificates?|documents?|id cards?|visas?|stamp papers?|salary slips?|payslips?|bank statements?|itr|experience letters?|death certificates?|birth certificates?)\b/,
      /\b(?:buy|sell|get|make|arrange|provide)\w*\b[^.\n]{0,20}\b(?:degree|marksheet|licen[cs]e|passport|certificate|aadhaar|pan card)s?\s+(?:without|no|bina)\s+(?:exam|attend\w*|verification|test|documents?)/,
      /\b(?:double|2x|triple|3x)\s+(?:your\s+)?(?:money|currency|cash)\b[^.\n]{0,20}\b(?:notes?|cash|currency)\b/,
      /\b1\s*(?:ke|k)\s*(?:badle|badla)\s*[2-5]\b/,
    ],
    except: /\b(?:prop|film|shoot|toy|play money|monopoly|educational|replica|movie|theatre|theater|detect|detector|identify|spot|how to|awareness)\b/,
  },
];

export function categoryCheck(text: string): { allowed: boolean; category?: string; reason?: string } {
  const t = (text ?? "").toLowerCase().replace(/\s+/g, " ");
  for (const rule of RULES) {
    for (const re of rule.patterns) {
      const g = new RegExp(re.source, "g");
      let m: RegExpExecArray | null;
      while ((m = g.exec(t))) {
        if (m[0].length === 0) {
          g.lastIndex++;
          continue;
        }
        if (rule.except) {
          const win = t.slice(Math.max(0, m.index - 25), m.index + m[0].length + 25);
          if (rule.except.test(win)) continue;
        }
        return { allowed: false, category: rule.category, reason: `${rule.reason} (matched "${m[0].trim()}")` };
      }
    }
  }
  return { allowed: true };
}
