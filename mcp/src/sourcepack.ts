// Deterministic source selection: which sites a query must / should cover. No network, no state.

export type Intent = "buy-catalog" | "compare" | "p2p-listing" | "rentals" | "flatmates" | "event" | "place-service" | "person-match" | "information" | "other";
export type Source = { domain: string; why: string; login_likely: boolean; urls: string[] };

const enc = encodeURIComponent;

// canonical city key -> aliases
const CITY_ALIASES: Record<string, string[]> = {
  gurgaon: ["gurgaon", "gurugram"], noida: ["noida", "greater noida"], delhi: ["delhi", "new delhi", "ncr"],
  bangalore: ["bangalore", "bengaluru", "bengalooru"], mumbai: ["mumbai", "bombay", "navi mumbai", "thane"], pune: ["pune"],
  hyderabad: ["hyderabad"], chennai: ["chennai"], kolkata: ["kolkata", "calcutta"], ahmedabad: ["ahmedabad"],
  jaipur: ["jaipur"], chandigarh: ["chandigarh"], kochi: ["kochi", "cochin"],
};
const SUBS: Record<string, string[]> = {
  gurgaon: ["gurgaon", "delhi"], noida: ["noida", "delhi"], delhi: ["delhi", "gurgaon", "noida"], bangalore: ["bangalore"],
  mumbai: ["mumbai"], pune: ["pune"], hyderabad: ["hyderabad"], chennai: ["chennai"], kolkata: ["kolkata"],
  ahmedabad: ["ahmedabad"], jaipur: ["jaipur"], chandigarh: ["chandigarh"], kochi: ["Kochi"],
};
const FB_SLUGS = new Set(["gurgaon", "delhi", "noida", "bangalore", "mumbai", "pune", "hyderabad", "chennai", "kolkata"]);

export function canonicalCity(s?: string | null): string | null {
  if (!s) return null;
  const t = s.toLowerCase();
  // longest alias first so "new delhi"/"navi mumbai" win
  const all = Object.entries(CITY_ALIASES).flatMap(([k, as]) => as.map((a) => [a, k] as const)).sort((a, b) => b[0].length - a[0].length);
  for (const [a, k] of all) if (new RegExp(`(?<![a-z])${a}(?![a-z])`).test(t)) return k;
  return null;
}
export function subredditsFor(city?: string | null): string[] {
  const k = canonicalCity(city);
  return k ? [...SUBS[k]] : [];
}

type Tmpl = { name: string; login: boolean; tmpl?: string; city?: "slug" | "title" };
const SITES: Record<string, Tmpl> = {
  "amazon.in": { name: "Amazon India", login: false, tmpl: "https://www.amazon.in/s?k={q}" },
  "flipkart.com": { name: "Flipkart", login: false, tmpl: "https://www.flipkart.com/search?q={q}" },
  "myntra.com": { name: "Myntra", login: false, tmpl: "https://www.myntra.com/{q}" },
  "ajio.com": { name: "AJIO", login: false, tmpl: "https://www.ajio.com/search/?text={q}" },
  "thesouledstore.com": { name: "The Souled Store", login: false, tmpl: "https://www.thesouledstore.com/search?q={q}" },
  "bewakoof.com": { name: "Bewakoof", login: false, tmpl: "https://www.bewakoof.com/search/{q}" },
  "redwolf.in": { name: "RedWolf", login: false, tmpl: "https://www.redwolf.in/search?q={q}" },
  "croma.com": { name: "Croma", login: false, tmpl: "https://www.croma.com/searchB?q={q}" },
  "reliancedigital.in": { name: "Reliance Digital", login: false, tmpl: "https://www.reliancedigital.in/search?q={q}" },
  "nykaa.com": { name: "Nykaa", login: false, tmpl: "https://www.nykaa.com/search/result/?q={q}" },
  "olx.in": { name: "OLX India", login: false, tmpl: "https://www.olx.in/items/q-{q}" },
  "cashify.in": { name: "Cashify", login: false },
  "quikr.com": { name: "Quikr", login: false },
  "zingoy.com": { name: "Zingoy", login: false },
  "woohoo.in": { name: "Woohoo", login: false },
  "nobroker.in": { name: "NoBroker", login: false },
  "magicbricks.com": { name: "MagicBricks", login: false },
  "99acres.com": { name: "99acres", login: false },
  "housing.com": { name: "Housing.com", login: false },
  "nestaway.com": { name: "NestAway", login: false },
  "district.in": { name: "District", login: false },
  "allevents.in": { name: "AllEvents", login: false, tmpl: "https://allevents.in/{city}/all?q={q}", city: "slug" },
  "lu.ma": { name: "Luma", login: false },
  "meetup.com": { name: "Meetup", login: false, tmpl: "https://www.meetup.com/find/?keywords={q}&location={city}", city: "title" },
  "highape.com": { name: "HighApe", login: false },
  "justdial.com": { name: "Justdial", login: false, tmpl: "https://www.justdial.com/{city}/{q}", city: "title" },
  "practo.com": { name: "Practo", login: false },
  "urbancompany.com": { name: "Urban Company", login: false },
  "sulekha.com": { name: "Sulekha", login: false },
  "x.com": { name: "X (Twitter)", login: true, tmpl: "https://x.com/search?q={q}&f=live" },
  "instagram.com": { name: "Instagram", login: true, tmpl: "https://www.instagram.com/explore/search/keyword/?q={q}" },
  "linkedin.com": { name: "LinkedIn", login: true, tmpl: "https://www.linkedin.com/search/results/content/?keywords={q}" },
};
const HIGHAPE_CITIES = new Set(["bangalore", "mumbai", "delhi", "pune", "hyderabad", "chennai"]);

function title(s: string) { return s.replace(/\b\w/g, (c) => c.toUpperCase()); }
function withCity(q: string, city?: string | null) {
  if (!city || canonicalCity(q) === canonicalCity(city)) return q;
  return `${q} ${city}`.trim();
}

function site(domain: string, why: string, q: string, city: string | null, forceLogin?: boolean): Source {
  const s = SITES[domain] ?? { name: domain, login: false };
  let urls: string[] = [];
  if (s.tmpl) {
    const k = canonicalCity(city);
    const needsCity = s.tmpl.includes("{city}");
    if (!needsCity || city) {
      const cityStr = s.city === "slug" ? (k ?? city!.toLowerCase().replace(/\s+/g, "-")) : s.city === "title" ? title(k ?? city!) : enc(city ?? "");
      urls = [s.tmpl.replace("{q}", enc(q)).replace("{city}", needsCity ? (s.city ? enc(cityStr) : cityStr) : "")];
    }
  }
  if (!urls.length) urls = [`https://www.${domain}/`];
  return { domain, why, login_likely: forceLogin ?? s.login, urls };
}

function redditSource(why: string, q: string, city: string | null, intent: Intent, forcedSubs: string[], notes: string[]): Source {
  const subs = [...forcedSubs, ...subredditsFor(city).filter((s) => !forcedSubs.some((f) => f.toLowerCase() === s.toLowerCase()))];
  const t = intent === "place-service" ? "year" : "month";
  const urls = subs.map((s) => `https://www.reddit.com/r/${s}/search/?q=${enc(q)}&restrict_sr=1&sort=new&t=${t}`);
  if (intent === "flatmates" || intent === "rentals") urls.push(`https://www.reddit.com/search/?q=${enc(withCity(q, city))}&sort=new&t=month`);
  else if (!subs.length) { urls.push(`https://www.reddit.com/search/?q=${enc(withCity(q, city))}&sort=new&t=${t}`); notes.push("No city subreddit known; using site-wide Reddit search."); }
  return { domain: "reddit.com", why, login_likely: false, urls };
}

function facebookSource(why: string, q: string, city: string | null, intent: Intent, notes: string[]): Source {
  const k = canonicalCity(city);
  const slug = k && FB_SLUGS.has(k) ? k : null;
  const qc = withCity(q, city);
  const urls: string[] = [];
  const posts = `https://www.facebook.com/search/posts/?q=${enc(qc)}`;
  const groups = `https://www.facebook.com/search/groups/?q=${enc(qc)}`;
  if (intent === "p2p-listing") {
    if (slug) urls.push(`https://www.facebook.com/marketplace/${slug}/search?query=${enc(q)}`);
    urls.push(posts, groups);
  } else if (intent === "rentals" || intent === "flatmates") {
    if (slug) urls.push(`https://www.facebook.com/marketplace/${slug}/propertyrentals?query=${enc(q)}`);
    urls.push(`https://www.facebook.com/search/groups/?q=${enc(city ? `flat and flatmates ${city}` : "flat and flatmates")}`, `https://www.facebook.com/search/posts/?q=${enc(qc)}`);
  } else if (intent === "event") {
    urls.push(`https://www.facebook.com/events/search/?q=${enc(qc)}`);
  } else urls.push(posts, groups);
  if (slug && (intent === "p2p-listing" || intent === "rentals" || intent === "flatmates")) notes.push("Facebook Marketplace city slugs are unverified; if a marketplace URL 404s, fall back to the group/posts search URLs.");
  else if (!slug && (intent === "p2p-listing" || intent === "rentals" || intent === "flatmates")) notes.push("No Facebook Marketplace slug for this city; Marketplace URL skipped.");
  return { domain: "facebook.com", why, login_likely: true, urls };
}

function xSource(why: string, q: string, city: string | null): Source {
  return { domain: "x.com", why, login_likely: true, urls: [`https://x.com/search?q=${enc(withCity(q, city))}&f=live`] };
}

type Forced = { key: string; sub?: string };
const PLAIN_FORCE: Record<string, string> = { olx: "olx.in", amazon: "amazon.in", flipkart: "flipkart.com", myntra: "myntra.com", x: "x.com", twitter: "x.com", insta: "instagram.com", instagram: "instagram.com", linkedin: "linkedin.com", nobroker: "nobroker.in", justdial: "justdial.com" };

export function parseShortcuts(raw: string): { query: string; shortcuts: string[]; forced: Forced[] } {
  let s = raw;
  const shortcuts: string[] = [];
  const forced: Forced[] = [];
  const take = (re: RegExp, fn: (m: RegExpExecArray) => void) => {
    s = s.replace(re, (...a) => { const m = a.slice(0, -2) as unknown as RegExpExecArray; fn(m); return " "; });
  };
  take(/(?<![\w/])reddit:\/\/(?:r\/([A-Za-z0-9_]+))?\S*/gi, (m) => { shortcuts.push(m[0].trim()); forced.push({ key: "reddit", sub: m[1] }); });
  take(/(?<![\w/])(?:fb|facebook):\/\/\S*/gi, (m) => { shortcuts.push(m[0].trim()); forced.push({ key: "facebook" }); });
  take(/(?<![\w/])(?:x|twitter):\/\/\S*/gi, (m) => { shortcuts.push(m[0].trim()); forced.push({ key: "x.com" }); });
  take(/(?<![\w/])r\/([A-Za-z0-9_]{2,})/g, (m) => { shortcuts.push(m[0]); forced.push({ key: "reddit", sub: m[1] }); });
  take(/(?<![\w/.])site:([A-Za-z0-9.-]+\.[A-Za-z]{2,})\S*/gi, (m) => { shortcuts.push(`site:${m[1].toLowerCase()}`); forced.push({ key: `site:${m[1].toLowerCase().replace(/^www\./, "")}` }); });
  take(/(?<![\w/.])(reddit|facebook|fb|olx|amazon|flipkart|myntra|twitter|insta|instagram|linkedin|nobroker|justdial|x):(?!\/\/)/gi, (m) => {
    const w = m[1].toLowerCase(); shortcuts.push(`${w}:`);
    forced.push({ key: w === "reddit" ? "reddit" : w === "fb" || w === "facebook" ? "facebook" : PLAIN_FORCE[w] });
  });
  return { query: s.replace(/\s+/g, " ").trim(), shortcuts, forced };
}

const COMMUNITY = new Set<Intent>(["p2p-listing", "rentals", "flatmates", "event", "place-service", "person-match"]);
const LOCAL_WORDS = /near me|\bgroups?\b|community|\bpeople\b|recommend|\banyone\b|meetup|\bparty\b|buy ?(\/|and|&) ?sell|\bused\b|second ?hand|\bflats?\b|\brooms?\b|\bpg\b|roommates?/i;
const FASHION = /\b(shirt|t-?shirt|tee|hoodie|jeans|dress|kurta|saree|sneakers?|shoes?|jacket|sweatshirt|trousers?|shorts|top|skirt|fashion|sweater|jogger)s?\b/i;
const MERCH = /\b(merch|printed|cartoon|anime|marvel|dc|graphic|naruto|batman|friends|harry potter|oversized)\b/i;
const ELECTRONICS = /\b(laptop|phone|smartphone|mobile|tv|television|headphones?|earbuds?|earphones?|tablet|camera|monitor|keyboard|mouse|speaker|smartwatch|ssd|gpu|console|ps5|charger|fridge|refrigerator|ac|washing machine)s?\b/i;
const BEAUTY = /\b(lipstick|serum|moisturi[sz]er|sunscreen|shampoo|skincare|makeup|perfume|foundation|nykaa|beauty|face ?wash)\b/i;
const VOUCHER = /voucher|gift ?card|coupon/i;
const BANKS: [RegExp, string][] = [
  [/\bsbi\b|state bank/i, "sbi.co.in"], [/\bhdfc\b/i, "hdfcbank.com"], [/\bicici\b/i, "icicibank.com"], [/\baxis\b/i, "axisbank.com"],
  [/\bkotak\b/i, "kotak.com"], [/\bpnb\b|punjab national/i, "pnbindia.in"], [/bank of baroda|\bbob\b/i, "bankofbaroda.in"],
  [/\brbi\b|repo rate|reserve bank|policy rate/i, "rbi.org.in"],
];

function monthYear(): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Kolkata", month: "long", year: "numeric" }).format(new Date());
}

export function sourcePack(input: { query: string; intent: Intent; city?: string }) {
  const { intent } = input;
  const { query: q, shortcuts, forced } = parseShortcuts(input.query ?? "");
  const cityParam = input.city?.trim() || null;
  const detected = canonicalCity(q);
  const city = cityParam ?? detected;
  const notes: string[] = [];
  if (shortcuts.length) notes.push(`Shortcuts detected and stripped from search text: ${shortcuts.join(", ")}.`);
  if (!cityParam && detected) notes.push(`City "${detected}" inferred from the query.`);
  if (!q) notes.push("Query is empty after stripping shortcuts.");

  const mand: Source[] = [];
  const rec: Source[] = [];
  const have = (d: string) => mand.some((s) => s.domain === d) || rec.some((s) => s.domain === d);
  const addM = (s: Source) => { if (!have(s.domain)) mand.push(s); };
  const addR = (s: Source) => { if (!have(s.domain)) rec.push(s); };

  // 1. forced sources first
  const forcedWhy = "requested by user";
  for (const f of forced) {
    if (f.key === "reddit") {
      const ex = mand.find((s) => s.domain === "reddit.com");
      if (ex) { if (f.sub) ex.urls.unshift(`https://www.reddit.com/r/${f.sub}/search/?q=${enc(q)}&restrict_sr=1&sort=new&t=month`); }
      else addM(redditSource(forcedWhy, q, city, intent, f.sub ? [f.sub] : [], notes));
    } else if (f.key === "facebook") addM(facebookSource(forcedWhy, q, city, intent, notes));
    else if (f.key.startsWith("site:")) {
      const d = f.key.slice(5);
      addM(SITES[d] ? site(d, forcedWhy, q, city) : { domain: d, why: forcedWhy, login_likely: false, urls: [`https://www.google.com/search?q=${enc(`site:${d} ${q}`)}`] });
    } else if (f.key === "x.com") addM(xSource(forcedWhy, q, city));
    else addM(site(f.key, forcedWhy, q, city));
  }

  const ecom = intent === "buy-catalog" || intent === "compare";
  const localish = intent === "other" && (LOCAL_WORDS.test(q) || !!detected);
  const community = COMMUNITY.has(intent) || localish;
  let google: string[] = [];

  if (community) {
    addM(redditSource("community posts and recommendations", q, city, intent, [], notes));
    addM(facebookSource("local groups, marketplace and posts", q, city, intent, notes));
    const R = (d: string, why: string) => addR(site(d, why, q, city));
    if (["event", "flatmates", "rentals", "person-match"].includes(intent)) addM(xSource("latest posts and announcements", q, city));
    else addR(xSource("latest posts and announcements", q, city));
    if (intent === "rentals" || intent === "flatmates") {
      for (const d of ["nobroker.in", "magicbricks.com", "99acres.com", "housing.com", "nestaway.com"]) R(d, "rental listings portal");
    } else if (intent === "p2p-listing") {
      if (VOUCHER.test(q)) for (const d of ["zingoy.com", "woohoo.in"]) R(d, "voucher marketplace");
      for (const d of ["olx.in", "cashify.in", "quikr.com"]) R(d, "used-goods marketplace");
    } else if (intent === "event") {
      for (const d of ["district.in", "allevents.in", "lu.ma", "meetup.com", "highape.com"]) {
        const k = canonicalCity(city);
        if (d === "highape.com" && k && !HIGHAPE_CITIES.has(k)) continue;
        R(d, "events listing");
      }
    } else if (intent === "place-service") {
      for (const d of ["justdial.com", "practo.com", "urbancompany.com", "sulekha.com"]) R(d, "local services directory");
    } else if (intent === "person-match") {
      for (const d of ["meetup.com", "linkedin.com"]) R(d, "people and groups");
    }
    google = [`${withCity(q, city)} (site:reddit.com OR site:facebook.com OR site:x.com)`, withCity(q, city)];
  } else if (ecom) {
    const merch = MERCH.test(q), fashion = FASHION.test(q) || merch, elec = ELECTRONICS.test(q), beauty = BEAUTY.test(q);
    const R = (d: string, why: string) => addR(site(d, why, q, city));
    const M = (d: string, why: string) => addM(site(d, why, q, city));
    let order: string[];
    if (beauty) order = ["nykaa.com", "amazon.in", "flipkart.com"];
    else if (merch) order = ["thesouledstore.com", "bewakoof.com", "redwolf.in", "myntra.com", "ajio.com", "amazon.in", "flipkart.com"];
    else if (fashion) order = ["myntra.com", "ajio.com", "amazon.in", "flipkart.com", "thesouledstore.com", "bewakoof.com"];
    else if (elec) order = ["amazon.in", "flipkart.com", "croma.com", "reliancedigital.in"];
    else order = ["amazon.in", "flipkart.com"];
    const why = merch ? "graphic/merch apparel retailer" : fashion ? "fashion retailer" : elec ? "electronics retailer" : beauty ? "beauty retailer" : "general retail marketplace";
    // forced retailers already count toward the top two
    let slots = Math.max(0, 2 - mand.filter((s) => SITES[s.domain] && !["x.com", "instagram.com", "linkedin.com"].includes(s.domain)).length);
    for (const d of order) { if (slots > 0 && !have(d)) { M(d, `top ${why}`); slots--; } else R(d, why); }
    if (intent === "compare") {
      const lap = /laptop|gaming|ps5|console|gpu/i.test(q);
      const sub = fashion ? "IndianFashionAddicts" : elec ? (lap ? "IndianGaming" : "IndiaTech") : null;
      const url = sub ? `https://www.reddit.com/r/${sub}/search/?q=${enc(q)}&restrict_sr=1&sort=relevance&t=year` : `https://www.reddit.com/search/?q=${enc(q)}&sort=relevance&t=year`;
      addR({ domain: "reddit.com", why: "owner opinions for comparison", login_likely: false, urls: [url] });
    }
    google = [`${q} buy online india`, `${q} price india`];
    notes.push(`E-commerce pack (${beauty ? "beauty" : merch ? "merch" : fashion ? "fashion" : elec ? "electronics" : "general"}); community sources not mandatory.`);
  } else {
    // information, or "other" without local words
    const bank = BANKS.filter(([re]) => re.test(q)).map(([, d]) => d);
    for (const d of bank) addR({ domain: d, why: "official primary source", login_likely: false, urls: [`https://www.${d}/`] });
    addR(redditSource("optional community opinions", q, intent === "information" ? null : city, intent, [], notes));
    google = [intent === "information" && !city ? q : withCity(q, city), `${q} ${monthYear()}`];
    if (intent === "information") notes.push("Information intent: prefer official/primary sources; social sources are optional.");
  }

  // limits: mandatory <= 3, total <= 8
  const overflow = mand.splice(3);
  rec.unshift(...overflow);
  rec.splice(Math.max(0, 8 - mand.length));
  if (overflow.length) notes.push(`Mandatory capped at 3; moved to recommended: ${overflow.map((s) => s.domain).join(", ")}.`);

  return { ok: true as const, intent, city: city ?? null, shortcuts, mandatory: mand, recommended: rec, google_queries: google.slice(0, 2), notes };
}
