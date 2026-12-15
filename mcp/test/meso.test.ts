import { describe, it, expect, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { openDb, type DB } from "../src/db.js";
import { registrableDomain } from "../src/domain.js";
import { normalizeUrl } from "../src/urls.js";
import { budgetCheck, budgetStatus, DEFAULT_LIMITS } from "../src/budget.js";
import { classifyBlock, extractJsonLdFromHtml, parsePage } from "../src/extract.js";
import { dedupeRun, diffResults, monitorDiff, putItems, queryItems, type Item } from "../src/results.js";
import { parseRobots, robotsAllows } from "../src/fetch.js";
import { loadSeeds, recordOutcome, getCardByDomain } from "../src/sitecards.js";

const fx = (n: string) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), "utf8");

function newRun(db: DB, id = "r1", limits = DEFAULT_LIMITS) {
  db.prepare("INSERT INTO runs (id, query, limits, started_at) VALUES (?,?,?,?)").run(id, "q", JSON.stringify(limits), "now");
  return id;
}
const chk = (db: DB, run_id: string, kind: any, url: string, depth?: number) => budgetCheck(db, { run_id, kind, url, depth }) as any;

describe("domain grouping", () => {
  it.each([
    ["https://old.reddit.com/r/x", "reddit.com"], ["www.reddit.com", "reddit.com"], ["https://shop.example.co.in/a", "example.co.in"],
    ["https://www.bbc.co.uk", "bbc.co.uk"], ["news.com.au", "news.com.au"], ["https://a.b.olx.in", "olx.in"], ["localhost", "localhost"],
    ["https://user.github.io/x", "user.github.io"],
  ])("%s -> %s", (i, o) => expect(registrableDomain(i)).toBe(o));
});

describe("url_normalize", () => {
  it("canonicalises Amazon", () => {
    const r = normalizeUrl("https://www.amazon.in/Some-Product-Name/dp/B0ABCDEFGH/ref=sr_1_3?keywords=x&qid=1&tag=foo&th=1");
    expect(r.url).toBe("https://www.amazon.in/dp/B0ABCDEFGH");
    expect(r.removed_params).toContain("tag");
  });
  it("Flipkart keeps pid, strips otracker/lid", () => {
    const r = normalizeUrl("https://www.flipkart.com/x/p/itm123?pid=MOBABC&lid=LSTMOB1&otracker=search&marketplace=FLIPKART");
    expect(r.url).toContain("pid=MOBABC");
    expect(r.url).toContain("marketplace=FLIPKART");
    expect(r.url).not.toMatch(/otracker|lid=/);
    expect(r.removed_params.sort()).toEqual(["lid", "otracker"]);
  });
  it("strips utm_*, fbclid, fragments", () => {
    const r = normalizeUrl("https://example.com/a?utm_source=x&UTM_medium=y&id=5&fbclid=zz#frag");
    expect(r.url).toBe("https://example.com/a?id=5");
  });
  it("keeps Shopify variant and YouTube v", () => {
    expect(normalizeUrl("https://shop.com/products/t?variant=123&utm_campaign=a").url).toBe("https://shop.com/products/t?variant=123");
    expect(normalizeUrl("https://www.youtube.com/watch?v=abc&si=q&igsh=1").url).toBe("https://www.youtube.com/watch?v=abc");
  });
});

describe("budget", () => {
  let db: DB;
  beforeEach(() => { db = openDb(":memory:"); newRun(db); });

  it("unknown run errors", () => expect(chk(db, "nope", "page", "https://a.com").ok).toBe(false));
  it("google: 2 allowed, third denied; counts pages not sites", () => {
    expect(chk(db, "r1", "google_search", "https://www.google.com/search?q=a").allowed).toBe(true);
    expect(chk(db, "r1", "google_search", "https://www.google.com/search?q=b").allowed).toBe(true);
    const d = chk(db, "r1", "google_search", "https://www.google.com/search?q=c");
    expect(d.allowed).toBe(false);
    const s = budgetStatus(db, "r1")!;
    expect(s.used.google_searches).toBe(2); expect(s.used.sites).toBe(0); expect(s.used.pages_per_run).toBe(2);
  });
  it("google rejects start>0 without recording", () => {
    expect(chk(db, "r1", "google_search", "https://www.google.com/search?q=a&start=10").allowed).toBe(false);
    expect(chk(db, "r1", "google_search", "https://www.google.com/search?q=a&start=0").allowed).toBe(true);
    expect(budgetStatus(db, "r1")!.used.google_searches).toBe(1);
  });
  it("depth 1-4 only", () => {
    expect(chk(db, "r1", "page", "https://a.com/x", 4).allowed).toBe(true);
    expect(chk(db, "r1", "page", "https://a.com/x", 5).allowed).toBe(false);
    expect(chk(db, "r1", "page", "https://a.com/x", 0).allowed).toBe(false);
    expect(budgetStatus(db, "r1")!.used.pages_per_run).toBe(1);
  });
  it("5 sites max, subdomains share a slot", () => {
    for (const h of ["a.com", "b.com", "c.co.in", "old.reddit.com", "d.com"]) expect(chk(db, "r1", "page", `https://${h}/`).allowed).toBe(true);
    expect(chk(db, "r1", "page", "https://www.reddit.com/r/x").allowed).toBe(true);
    const d = chk(db, "r1", "page", "https://e.com/");
    expect(d.allowed).toBe(false); expect(d.reason).toMatch(/sites/);
    expect(budgetStatus(db, "r1")!.used.sites).toBe(5);
  });
  it("site_query: 4 per site, each also uses a page, forced depth 1", () => {
    for (let i = 0; i < 4; i++) expect(chk(db, "r1", "site_query", `https://a.com/s?q=${i}`, 3).allowed).toBe(true);
    expect(chk(db, "r1", "site_query", "https://a.com/s?q=9").allowed).toBe(false);
    expect(chk(db, "r1", "site_query", "https://b.com/s?q=1").allowed).toBe(true);
    const s = budgetStatus(db, "r1")!;
    expect(s.used.per_site["a.com"]).toEqual({ queries: 4, pages: 4, max_depth: 1 });
    expect(chk(db, "r1", "page", "https://a.com/item", 2).allowed).toBe(true);
  });
  it("pages_per_site 25", () => {
    for (let i = 0; i < 25; i++) expect(chk(db, "r1", "page", `https://a.com/${i}`, 1).allowed).toBe(true);
    const d = chk(db, "r1", "page", "https://www.a.com/26");
    expect(d.allowed).toBe(false); expect(d.reason).toMatch(/pages_per_site/);
  });
  it("pages_per_run 120 (incl. SERPs)", () => {
    const lim = { ...DEFAULT_LIMITS, pages_per_site: 1000, sites: 1000 };
    newRun(db, "r2", lim);
    chk(db, "r2", "google_search", "https://www.google.com/search?q=a");
    for (let i = 0; i < 119; i++) expect(chk(db, "r2", "page", `https://s${i}.com/`).allowed).toBe(true);
    expect(chk(db, "r2", "page", "https://z.com/").allowed).toBe(false);
    expect(chk(db, "r2", "google_search", "https://www.google.com/search?q=b").allowed).toBe(false);
  });
  it("denied checks record nothing; runs are isolated", () => {
    newRun(db, "r3");
    for (let i = 0; i < 5; i++) chk(db, "r3", "page", `https://s${i}.com/`);
    chk(db, "r3", "page", "https://x.com/");
    expect(budgetStatus(db, "r3")!.used.pages_per_run).toBe(5);
    expect(budgetStatus(db, "r1")!.used.pages_per_run).toBe(0);
  });
  it("custom limits from run row apply", () => {
    newRun(db, "r4", { ...DEFAULT_LIMITS, sites: 1 });
    expect(chk(db, "r4", "page", "https://a.com/").allowed).toBe(true);
    expect(chk(db, "r4", "page", "https://b.com/").allowed).toBe(false);
  });
});

describe("jsonld extraction", () => {
  const items = extractJsonLdFromHtml(fx("product.html"));
  it("handles @graph, arrays, offers", () => {
    const p = items.find((i) => i.type === "Product" && i.name === "Cool Phone");
    expect(p.brand).toBe("Acme");
    expect(p.offers[0]).toMatchObject({ price: 24999, currency: "INR", availability: "InStock" });
    expect(items.some((i) => i.name === "x")).toBe(false);
  });
  it("events and item lists", () => {
    const e = items.find((i) => i.type === "Event");
    expect(e).toMatchObject({ name: "Jazz Night", venue: "Blue Hall", address: "1 MG Rd, Pune" });
    expect(items.find((i) => i.type === "ItemList").items[0].name).toBe("A");
  });
  it("parsePage: canonical, links, embedded keys, clean text", () => {
    const p = parsePage(fx("product.html"), "https://shop.test/p/cool-phone?x=1");
    expect(p.canonical).toBe("https://shop.test/p/cool-phone");
    expect(p.links.map((l) => l.href)).toEqual(["https://shop.test/p/other?x=1"]);
    expect(p.embedded_json_keys).toEqual(expect.arrayContaining(["__NEXT_DATA__", "window.__INITIAL_STATE__"]));
    expect(p.text).toContain("Great phone"); expect(p.text).not.toContain("junk");
    expect(p.jsonld.length).toBe(4);
  });
  it("tolerates bad JSON", () => expect(extractJsonLdFromHtml('<script type="application/ld+json">{bad</script>')).toEqual([]));
});

describe("block classification", () => {
  const cls = (st: number, html: string) => classifyBlock(st, html, parsePage(html, "https://x.test/"));
  it("status codes", () => { expect(cls(403, "<html>")).toBe("forbidden"); expect(cls(429, "x")).toBe("rate_limited"); });
  it("captcha markers", () => {
    expect(cls(200, fx("captcha.html"))).toBe("captcha");
    expect(cls(200, "<html><div id='px-captcha'></div>" + "a".repeat(500))).toBe("captcha");
    expect(cls(200, "<title>Access Denied</title>" + "a ".repeat(400))).toBe("captcha");
  });
  it("cloudflare challenge", () => expect(cls(200, "<html><script src='/cdn-cgi/challenge-platform/cf-chl-x'></script>" + "a".repeat(400))).toBe("challenge"));
  it("tiny body", () => expect(cls(200, "<html></html>")).toBe("challenge"));
  it("normal page and JSON pass", () => {
    expect(cls(200, fx("product.html"))).toBeNull();
    expect(cls(200, '{"a":1}')).toBeNull();
  });
});

describe("robots", () => {
  const rules = parseRobots("User-agent: Googlebot\nDisallow: /g\n\nUser-agent: *\nDisallow: /private\nAllow: /private/ok\nDisallow: /*.pdf$\n");
  it("applies * group, longest match", () => {
    expect(robotsAllows(rules, "/private/x")).toBe(false);
    expect(robotsAllows(rules, "/private/ok")).toBe(true);
    expect(robotsAllows(rules, "/g")).toBe(true);
    expect(robotsAllows(rules, "/a.pdf")).toBe(false);
    expect(robotsAllows(rules, "/a.pdf?x")).toBe(true);
  });
});

const item = (o: Partial<Item>): Item => ({ source_url: "https://a.com/1", source_domain: "a.com", title: "T", entity_type: "product", fields: {}, evidence: "e", fetched_at: "t", ...o });

describe("dedupe and monitor_diff", () => {
  let db: DB;
  beforeEach(() => { db = openDb(":memory:"); newRun(db, "r1"); newRun(db, "r2"); });
  it("merges same normalized url", () => {
    putItems(db, "r1", [item({ source_url: "https://a.com/p?utm_source=x&id=1" }), item({ source_url: "https://a.com/p?id=1" }), item({ source_url: "https://a.com/other?id=2", title: "Different thing" })]);
    expect(dedupeRun(db, "r1")).toEqual({ kept: 2, merged: 1 });
    expect(queryItems(db, "r1")).toHaveLength(2);
  });
  it("merges fuzzy title + price + locality, not different price/locality", () => {
    putItems(db, "r1", [
      item({ source_url: "https://a.com/1", title: "2BHK flat Koramangala", fields: { price: 30000, locality: "Koramangala" } }),
      item({ source_url: "https://b.com/9", source_domain: "b.com", title: "2BHK Flat in Koramangala", fields: { price: "30,000", locality: "koramangala" } }),
      item({ source_url: "https://c.com/3", title: "2BHK flat Koramangala", fields: { price: 35000, locality: "Koramangala" } }),
      item({ source_url: "https://d.com/4", title: "2BHK flat Koramangala", fields: { price: 30000, locality: "Whitefield" } }),
    ]);
    expect(dedupeRun(db, "r1")).toEqual({ kept: 3, merged: 1 });
  });
  it("monitor_diff new/changed/removed; unknown monitor null", () => {
    expect(monitorDiff(db, "m", "r1")).toBeNull();
    db.prepare("INSERT INTO monitors (name, query, spec, created_at) VALUES ('m','q','{}','t')").run();
    putItems(db, "r1", [item({ source_url: "https://a.com/1", fields: { price: 100 } }), item({ source_url: "https://a.com/2", title: "Gone" })]);
    const first = monitorDiff(db, "m", "r1")!;
    expect(first.previous_run_id).toBeNull(); expect(first.new).toHaveLength(2);
    putItems(db, "r2", [item({ source_url: "https://a.com/1?utm_source=z", fields: { price: 90 } }), item({ source_url: "https://a.com/3", title: "Fresh" })]);
    const d = monitorDiff(db, "m", "r2")!;
    expect(d.previous_run_id).toBe("r1");
    expect(d.new.map((i) => i.title)).toEqual(["Fresh"]);
    expect(d.removed.map((i) => i.title)).toEqual(["Gone"]);
    expect(d.changed[0].changes.price).toEqual([100, 90]);
    expect(monitorDiff(db, "m", "r2")!.previous_run_id).toBe("r1"); // idempotent
  });
  it("diffResults empty", () => expect(diffResults([], [])).toEqual({ new: [], changed: [], removed: [] }));
});

describe("site cards", () => {
  it("records outcomes and skips missing seeds", () => {
    const db = openDb(":memory:");
    expect(loadSeeds(db, "/nonexistent/seeds.json")).toBe(0);
    recordOutcome(db, "a.com", null); recordOutcome(db, "a.com", "captcha");
    const c = getCardByDomain(db, "a.com")!;
    expect(c.success_count).toBe(1); expect(c.fail_count).toBe(1); expect(c.block_history[0].kind).toBe("captcha");
  });
});
