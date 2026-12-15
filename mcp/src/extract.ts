import { parse, type HTMLElement } from "node-html-parser";

export type Blocked = null | "captcha" | "forbidden" | "rate_limited" | "timeout" | "challenge" | "network" | "login_wall" | "consent";

export interface Page {
  title: string; canonical: string | null; jsonld: any[]; embedded_json_keys: string[];
  text: string; links: { href: string; text: string }[];
  script_count?: number;
}

const EMBED_MARKERS: [string, RegExp][] = [
  ["__NEXT_DATA__", /__NEXT_DATA__/],
  ["window.__INITIAL_STATE__", /__INITIAL_STATE__/],
  ["window.__PRELOADED_STATE__", /__PRELOADED_STATE__/],
  ["window.__NUXT__", /__NUXT__/],
  ["window.__APOLLO_STATE__", /__APOLLO_STATE__/],
  ["window.__INITIAL_DATA__", /__INITIAL_DATA__/],
  ["ytInitialData", /ytInitialData/],
  ["__remixContext", /__remixContext/],
  ["__SVELTEKIT_DATA__", /__sveltekit|__SVELTEKIT/],
  ["window.__data", /window\.__data\s*=/],
];

export function extractJsonLdRaw(root: HTMLElement): any[] {
  const out: any[] = [];
  const visit = (n: any) => {
    if (Array.isArray(n)) return n.forEach(visit);
    if (n && typeof n === "object") {
      if (Array.isArray(n["@graph"])) {
        const { "@graph": g, ...rest } = n;
        if (Object.keys(rest).some((k) => k !== "@context")) out.push(rest);
        visit(g);
      } else out.push(n);
    }
  };
  for (const s of root.querySelectorAll('script[type="application/ld+json"]')) {
    const raw = s.text.trim();
    if (!raw) continue;
    try { visit(JSON.parse(raw)); } catch {
      try { visit(JSON.parse(raw.replace(/[\u0000-\u001f]+/g, " "))); } catch { /* skip */ }
    }
  }
  return out;
}

export function parsePage(html: string, baseUrl: string, maxText = 40000, maxLinks = 200): Page {
  const root = parse(html, { blockTextElements: { script: true, style: true, noscript: true, pre: true } });
  const jsonld = extractJsonLdRaw(root);
  const script_count = root.querySelectorAll("script").length;
  const embedded = new Set<string>();
  for (const [k, re] of EMBED_MARKERS) if (re.test(html)) embedded.add(k);
  for (const s of root.querySelectorAll('script[type="application/json"]')) {
    const id = s.getAttribute("id");
    if (id) embedded.add(id);
  }
  const title = (root.querySelector("title")?.text ?? root.querySelector('meta[property="og:title"]')?.getAttribute("content") ?? "").replace(/\s+/g, " ").trim();
  let canonical: string | null = root.querySelector('link[rel="canonical"]')?.getAttribute("href") ?? null;
  if (canonical) { try { canonical = new URL(canonical, baseUrl).toString(); } catch { /* keep */ } }

  const links: { href: string; text: string }[] = [];
  const seen = new Set<string>();
  for (const a of root.querySelectorAll("a[href]")) {
    const h = a.getAttribute("href")!;
    if (/^(javascript:|mailto:|tel:|#)/i.test(h)) continue;
    let abs: string;
    try { abs = new URL(h, baseUrl).toString(); } catch { continue; }
    if (seen.has(abs)) continue;
    seen.add(abs);
    links.push({ href: abs, text: a.text.replace(/\s+/g, " ").trim().slice(0, 150) });
    if (links.length >= maxLinks) break;
  }
  for (const sel of ["script", "style", "noscript", "svg", "template", "iframe"]) root.querySelectorAll(sel).forEach((n) => n.remove());
  const body = root.querySelector("body") ?? root;
  const text = body.structuredText.replace(/[ \t ]+/g, " ").replace(/\n\s*\n+/g, "\n").trim().slice(0, maxText);
  return { title, canonical, jsonld, embedded_json_keys: [...embedded], text, links, script_count };
}

export function classifyBlock(status: number, html: string, page?: Pick<Page, "title" | "text">): Blocked {
  if (status === 429) return "rate_limited";
  if (status === 403) return "forbidden";
  const lower = html.toLowerCase();
  if (lower.includes("cf-chl") || lower.includes("px-captcha") || lower.includes("just a moment...") && lower.includes("challenge")) {
    return lower.includes("px-captcha") ? "captcha" : "challenge";
  }
  const head = ((page?.title ?? "") + " " + (page?.text ?? "").slice(0, 2000)).toLowerCase();
  const short = (page?.text ?? html).length < 3000;
  if (/robot check|access denied|are you a (human|robot)|verify you are (a )?human|unusual traffic/.test(head)) return "captcha";
  if (short && /captcha/.test(head)) return "captcha";
  if (status >= 200 && status < 300 && html.trim().length < 300 && !/^[\[{]/.test(html.trim())) return "challenge";
  return null;
}

// ---- JSON-LD normalisation ----
const arr = (v: any): any[] => (v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]);
const typesOf = (n: any): string[] => arr(n?.["@type"]).map(String);
const str = (v: any): string | undefined => {
  if (v === undefined || v === null) return undefined;
  if (typeof v === "string" || typeof v === "number") return String(v);
  if (typeof v === "object") return str(v.name ?? v["@id"] ?? v.url);
  return undefined;
};
const imgOf = (v: any): string | undefined => { const f = arr(v)[0]; return typeof f === "string" ? f : f?.url ?? f?.contentUrl; };
const addr = (a: any): string | undefined => {
  if (!a) return undefined;
  if (typeof a === "string") return a;
  return [a.streetAddress, a.addressLocality, a.addressRegion, a.postalCode, str(a.addressCountry)].filter(Boolean).join(", ") || undefined;
};
const prune = (o: Record<string, any>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && !(Array.isArray(v) && !v.length)));

function offer(o: any) {
  const price = o.price ?? o.lowPrice ?? o.priceSpecification?.price;
  return prune({
    type: "Offer", price: price !== undefined ? Number(String(price).replace(/,/g, "")) || str(price) : undefined,
    currency: o.priceCurrency ?? o.priceSpecification?.priceCurrency, availability: str(o.availability)?.replace(/^https?:\/\/schema\.org\//, ""),
    url: str(o.url), seller: str(o.seller), valid_until: o.priceValidUntil,
    ...(o.highPrice !== undefined ? { high_price: Number(o.highPrice) } : {}),
  });
}

export function normalizeJsonLd(nodes: any[]): any[] {
  const out: any[] = [];
  const walk = (n: any) => {
    if (!n || typeof n !== "object") return;
    const t = typesOf(n);
    const has = (re: RegExp) => t.some((x) => re.test(x));
    if (has(/^ItemList$/)) {
      out.push(prune({
        type: "ItemList", name: str(n.name),
        items: arr(n.itemListElement).map((e: any) => {
          const it = e?.item ?? e;
          const norm = normalizeJsonLd([typeof it === "string" ? { "@type": "Thing", url: it } : it])[0];
          return norm ?? prune({ url: str(it?.url ?? it), name: str(it?.name), position: e?.position });
        }),
      }));
    } else if (has(/^(Product|ProductGroup|IndividualProduct|Vehicle|Car)$/)) {
      const offs = arr(n.offers).flatMap((o: any) => (o?.offers ? arr(o.offers) : [o])).filter(Boolean).map(offer);
      out.push(prune({
        type: "Product", name: str(n.name), brand: str(n.brand), sku: str(n.sku ?? n.mpn), image: imgOf(n.image),
        url: str(n.url), description: str(n.description)?.slice(0, 500), offers: offs,
        rating: n.aggregateRating ? prune({ value: Number(n.aggregateRating.ratingValue), count: Number(n.aggregateRating.reviewCount ?? n.aggregateRating.ratingCount) || undefined }) : undefined,
      }));
    } else if (has(/^Offer$|^AggregateOffer$/)) {
      out.push({ ...offer(n), item: str(n.itemOffered), name: str(n.name) });
    } else if (has(/Event$/)) {
      const loc = arr(n.location)[0];
      out.push(prune({
        type: "Event", name: str(n.name), start: n.startDate, end: n.endDate, url: str(n.url), image: imgOf(n.image),
        description: str(n.description)?.slice(0, 500), status: str(n.eventStatus)?.replace(/^https?:\/\/schema\.org\//, ""),
        venue: typeof loc === "string" ? loc : str(loc), address: addr(loc?.address),
        offers: arr(n.offers).map(offer),
        organizer: str(n.organizer),
      }));
    } else if (has(/^(Place|LocalBusiness|Restaurant|Store|Organization|.*Business|.*Store|Hotel|LodgingBusiness|Residence|Accommodation|ApartmentComplex|HousingComplex)$/) && !has(/^(Person)$/)) {
      out.push(prune({
        type: "Place", name: str(n.name), address: addr(n.address), telephone: str(n.telephone), url: str(n.url),
        lat: n.geo?.latitude !== undefined ? Number(n.geo.latitude) : undefined, lon: n.geo?.longitude !== undefined ? Number(n.geo.longitude) : undefined,
        price_range: str(n.priceRange), opening_hours: arr(n.openingHours).length ? arr(n.openingHours) : undefined,
        rating: n.aggregateRating ? Number(n.aggregateRating.ratingValue) : undefined, subtype: t[0] !== "Place" ? t[0] : undefined,
      }));
    }
  };
  nodes.forEach(walk);
  return out;
}

export function extractJsonLdFromHtml(html: string) {
  const root = parse(html, { blockTextElements: { script: true, style: true, noscript: true, pre: true } });
  return normalizeJsonLd(extractJsonLdRaw(root));
}
