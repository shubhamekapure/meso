import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { openDb } from "../src/db.js";
import { DEFAULT_LIMITS } from "../src/budget.js";
import { browserOpen, browserSearchGoogle, browserSessionStatus, wantHeadfulFor, classifyBrowserPage, classifyGoogle, parseGoogleSerp, resolveSerp, unwrapGoogleUrl, type PageLoader } from "../src/browser.js";
import { suggestBrowser } from "../src/fetch.js";

const fx = (n: string) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), "utf8");
const newRun = (db: any, id = "r1", limits: any = DEFAULT_LIMITS) =>
  db.prepare("INSERT INTO runs (id, query, limits, started_at) VALUES (?,?,?,?)").run(id, "q", JSON.stringify(limits), "now");
const html = (title: string, body: string) => `<html><head><title>${title}</title></head><body>${body}</body></html><!-- ${"p".repeat(400)} -->`;
const loaderOf = (r: Partial<{ status: number; final_url: string; html: string; timeout: boolean }>, calls: any[] = []): PageLoader =>
  async (url, o) => { calls.push({ url, o }); return { status: 200, final_url: url, html: "", ...r }; };
const nowait = { skipThrottle: true };

describe("google url unwrapping", () => {
  it("unwraps /url?q=", () => expect(unwrapGoogleUrl("/url?q=https://a.com/x%3Fy%3D1&sa=U")).toBe("https://a.com/x?y=1"));
  it("unwraps /url?url=", () => expect(unwrapGoogleUrl("/url?sa=t&url=https%3A%2F%2Fb.in%2Fp")).toBe("https://b.in/p"));
  it("keeps direct links", () => expect(unwrapGoogleUrl("https://c.in/p")).toBe("https://c.in/p"));
  it("rejects internal google links", () => {
    expect(unwrapGoogleUrl("/search?q=x&start=10")).toBeNull();
    expect(unwrapGoogleUrl("https://www.google.com/maps")).toBeNull();
    expect(unwrapGoogleUrl("javascript:void(0)")).toBeNull();
  });
});

describe("google SERP parsing (fixture)", () => {
  const r = parseGoogleSerp(fx("google-serp.html"));
  it("extracts organic results with real targets, skipping internal and duplicate links", () => {
    expect(r.map((x) => x.url)).toEqual([
      "https://www.bewakoof.com/f/cartoon-hoodies",
      "https://www.myntra.com/cartoon-hoodie",
      "https://www.reddit.com/r/IndianFashionAddicts/comments/abc/cartoon_hoodie/",
    ]);
  });
  it("captures titles and snippets", () => {
    expect(r[0].title).toMatch(/Bewakoof/);
    expect(r[0].snippet).toMatch(/starting at ₹799/);
    expect(r[2].snippet).toMatch(/anime and cartoon print/);
  });
  it("status ok when results exist", () => expect(classifyGoogle("https://www.google.com/search?q=x", fx("google-serp.html"), r.length)).toBe("ok"));
  it("detects consent and captcha pages", () => {
    expect(classifyGoogle("https://consent.google.com/m?continue=x", html("Before you continue to Google", "Before you continue to Google"), 0)).toBe("consent");
    expect(classifyGoogle("https://www.google.com/sorry/index?continue=x", html("Sorry", "Our systems have detected unusual traffic"), 0)).toBe("captcha");
    expect(classifyGoogle("https://www.google.com/search?q=x", html("x", "nothing"), 0)).toBe("no_results");
  });
  it("resolves opaque /goto links via injected resolver and drops unresolvable", async () => {
    const res = await resolveSerp([
      { title: "a", url: "", snippet: "", goto: "https://www.google.com/goto?url=A" },
      { title: "b", url: "https://b.com", snippet: "", goto: "https://www.google.com/goto?url=B", url_approx: true },
      { title: "c", url: "https://c.com/x", snippet: "" },
    ], async (u) => (u.endsWith("A") ? "https://a.com/p" : null));
    expect(res.map((x) => x.url)).toEqual(["https://a.com/p", "https://b.com", "https://c.com/x"]);
    expect(res[1].url_approx).toBe(true);
  });
});

describe("blocked / login-wall classification", () => {
  const cls = (status: number, h: string, fin: string, req = fin) => {
    const text = h.replace(/<[^>]+>/g, " ");
    return classifyBrowserPage(status, h, fin, req, { title: "", text });
  };
  it("redirect to /login is a login wall", () => expect(cls(200, html("Log in", "<form><input type=password></form> Log in to continue"), "https://www.facebook.com/login/?next=x", "https://www.facebook.com/groups/1")).toBe("login_wall"));
  it("password form on short page", () => expect(cls(200, html("Sign in", '<input type="password"> Sign in'), "https://x.com/a")).toBe("login_wall"));
  it("login page requested directly is not flagged by path", () => expect(cls(200, html("Welcome", "x ".repeat(2000)), "https://x.com/login")).toBeNull());
  it("captcha, challenge, 403", () => {
    expect(cls(200, html("Robot Check", "Enter the characters you see"), "https://amazon.in/x")).toBe("captcha");
    expect(cls(200, html("Just a moment...", "cf-chl challenge"), "https://x.com")).toBe("challenge");
    expect(cls(403, "<html></html>", "https://x.com")).toBe("forbidden");
    expect(cls(202, html("", ""), "https://amazon.in/")).toBe("challenge");
  });
  it("normal page", () => expect(cls(200, html("Shop", "<p>" + "hoodie ".repeat(600) + "</p>"), "https://shop.in/x")).toBeNull());
});

describe("suggest_browser heuristic", () => {
  it("blocked => true", () => expect(suggestBrowser("captcha", 5000, 0)).toBe(true));
  it("JS shell => true", () => expect(suggestBrowser(null, 120, 12)).toBe(true));
  it("rich page => false", () => expect(suggestBrowser(null, 8000, 30)).toBe(false));
  it("small static page => false", () => expect(suggestBrowser(null, 120, 1)).toBe(false));
});

describe("browser_open with mocked loader", () => {
  const page = html("Cartoon Hoodie", `<link rel="canonical" href="https://shop.in/p/1"><script type="application/ld+json">{"@type":"Product","name":"Hoodie","offers":{"price":"799","priceCurrency":"INR"}}</script><a href="/p/2">Other</a><p>${"hoodie ".repeat(100)}</p>`);
  it("returns http_fetch shape with tier browser, logs, enforces budget", async () => {
    const db = openDb(":memory:"); newRun(db);
    const calls: any[] = [];
    const r: any = await browserOpen(db, { run_id: "r1", url: "https://shop.in/p/1", depth: 2, scrolls: 9, wait_for: "networkidle" }, loaderOf({ html: page }, calls), nowait);
    expect(r.out).toMatchObject({ ok: true, status: 200, blocked: null, tier: "browser", title: "Cartoon Hoodie", canonical: "https://shop.in/p/1" });
    expect(r.out.jsonld).toHaveLength(1);
    expect(r.out.links[0].href).toBe("https://shop.in/p/2");
    expect(calls[0].o).toEqual({ wait_for: "networkidle", scrolls: 3 }); // clamped
    const log = db.prepare("SELECT tier, domain, depth FROM fetch_log").all() as any[];
    expect(log).toEqual([{ tier: "browser", domain: "shop.in", depth: 2 }]);
    const used = db.prepare("SELECT kind, depth FROM budget_usage").all() as any[];
    expect(used).toEqual([{ kind: "page", depth: 2 }]);
  });
  it("site_query kind consumes a query", async () => {
    const db = openDb(":memory:"); newRun(db);
    await browserOpen(db, { run_id: "r1", url: "https://shop.in/search?q=x", kind: "site_query" }, loaderOf({ html: page }), nowait);
    expect(db.prepare("SELECT kind FROM budget_usage").all()).toEqual([{ kind: "site_query" }]);
  });
  it("denies over budget without loading", async () => {
    const db = openDb(":memory:"); newRun(db, "r1", { ...DEFAULT_LIMITS, sites: 1 });
    const calls: any[] = [];
    await browserOpen(db, { run_id: "r1", url: "https://a.in/" }, loaderOf({ html: page }, calls), nowait);
    const r: any = await browserOpen(db, { run_id: "r1", url: "https://b.in/" }, loaderOf({ html: page }, calls), nowait);
    expect(r.error.error).toBe("budget_denied");
    expect(calls).toHaveLength(1);
    const d: any = await browserOpen(db, { run_id: "r1", url: "https://a.in/x", depth: 5 }, loaderOf({ html: page }, calls), nowait);
    expect(d.error.error).toBe("budget_denied");
    const u: any = await browserOpen(db, { run_id: "nope", url: "https://a.in/" }, loaderOf({}), nowait);
    expect(u.error.error).toBe("unknown_run");
  });
  it("classifies login wall and timeout, records in site card", async () => {
    const db = openDb(":memory:"); newRun(db);
    const r: any = await browserOpen(db, { run_id: "r1", url: "https://www.facebook.com/groups/1" },
      loaderOf({ final_url: "https://www.facebook.com/login/?next=1", html: html("Log in to Facebook", '<input type="password"> Log in to continue') }), nowait);
    expect(r.out.blocked).toBe("login_wall"); expect(r.out.ok).toBe(false);
    const t: any = await browserOpen(db, { run_id: "r1", url: "https://www.facebook.com/groups/2" }, loaderOf({ timeout: true, status: 0 }), nowait);
    expect(t.out.blocked).toBe("timeout");
    const card = JSON.parse((db.prepare("SELECT data FROM site_cards WHERE domain='facebook.com'").get() as any).data);
    expect(card.block_history.map((b: any) => b.kind)).toEqual(["login_wall", "timeout"]);
  });
});

describe("browser_search_google with mocked loader", () => {
  it("budgets, parses, unwraps", async () => {
    const db = openDb(":memory:"); newRun(db);
    const calls: any[] = [];
    const r: any = await browserSearchGoogle(db, { run_id: "r1", query: "cartoon hoodie india" }, loaderOf({ html: fx("google-serp.html") }, calls));
    expect(calls[0].url).toBe("https://www.google.com/search?q=cartoon%20hoodie%20india&gl=in&hl=en-IN");
    expect(r.out).toMatchObject({ ok: true, blocked: null, serp_status: "ok", tier: "browser" });
    expect(r.out.results).toHaveLength(3);
    expect(db.prepare("SELECT kind FROM budget_usage").all()).toEqual([{ kind: "google_search" }]);
  });
  it("reports captcha without solving and enforces the 2-search cap", async () => {
    const db = openDb(":memory:"); newRun(db);
    const l = loaderOf({ final_url: "https://www.google.com/sorry/index", html: html("Sorry", "unusual traffic from your computer network") });
    const r: any = await browserSearchGoogle(db, { run_id: "r1", query: "a" }, l);
    expect(r.out.blocked).toBe("captcha"); expect(r.out.results).toEqual([]);
    await browserSearchGoogle(db, { run_id: "r1", query: "b" }, l);
    const third: any = await browserSearchGoogle(db, { run_id: "r1", query: "c" }, l);
    expect(third.error.error).toBe("budget_denied");
  });
});

describe("personal browser mode", () => {
  const page = html("Thread", "<p>" + "post ".repeat(100) + "</p>");
  const disallow = async () => [{ allow: false, path: "/" }];
  const setMode = (db: any, v: string) => db.prepare("INSERT INTO profile (key, value) VALUES ('browser_mode', ?)").run(JSON.stringify(v));

  it("standard mode (default) keeps the robots check", async () => {
    const db = openDb(":memory:"); newRun(db);
    const calls: any[] = [];
    const r: any = await browserOpen(db, { run_id: "r1", url: "https://www.reddit.com/r/pune" }, loaderOf({ html: page }, calls), { skipThrottle: true, robots: disallow });
    expect(r.out.blocked).toBe("forbidden"); expect(r.out.robots_disallowed).toBe(true); expect(r.out.mode).toBe("standard");
    expect(calls).toHaveLength(0);
  });
  it("personal mode skips robots but keeps budget; logs and returns mode", async () => {
    const db = openDb(":memory:"); newRun(db, "r1", { ...DEFAULT_LIMITS, sites: 1 }); setMode(db, "personal");
    const calls: any[] = [];
    let robotsCalled = false;
    const robots = async () => { robotsCalled = true; return [{ allow: false, path: "/" }]; };
    const r: any = await browserOpen(db, { run_id: "r1", url: "https://www.reddit.com/r/pune" }, loaderOf({ html: page }, calls), { skipThrottle: true, robots });
    expect(robotsCalled).toBe(false); expect(r.out.ok).toBe(true); expect(r.out.mode).toBe("personal"); expect(calls).toHaveLength(1);
    expect((db.prepare("SELECT mode FROM fetch_log").get() as any).mode).toBe("personal");
    const d: any = await browserOpen(db, { run_id: "r1", url: "https://other.com/" }, loaderOf({ html: page }, calls), { skipThrottle: true });
    expect(d.error.error).toBe("budget_denied");
  });
  it("personal login wall gives site-specific hint", async () => {
    const db = openDb(":memory:"); newRun(db); setMode(db, "personal");
    const r: any = await browserOpen(db, { run_id: "r1", url: "https://www.facebook.com/groups/1" },
      loaderOf({ final_url: "https://www.facebook.com/login/?next=1", html: html("Log in to Facebook", '<input type="password"> Log in to continue') }), nowait);
    expect(r.out.blocked).toBe("login_wall"); expect(r.out.login_hint).toMatch(/browser_login_window for facebook\.com once/);
  });
  it("profile-lock error surfaces as profile_locked", async () => {
    const db = openDb(":memory:"); newRun(db); setMode(db, "personal");
    const l: PageLoader = async () => { throw new Error("meso personal browser mode needs the main meso Chrome profile, but it is in use: close the other meso session or the visible login window, then retry."); };
    const r: any = await browserOpen(db, { run_id: "r1", url: "https://x.com/search?q=a" }, l, nowait);
    expect(r.error.error).toBe("profile_locked"); expect(r.error.message).toMatch(/close the other meso session or the visible login window/);
    const g: any = await browserSearchGoogle(db, { run_id: "r1", query: "a" }, l);
    expect(g.error.error).toBe("profile_locked");
  });
  it("google result carries mode", async () => {
    const db = openDb(":memory:"); newRun(db); setMode(db, "personal");
    const r: any = await browserSearchGoogle(db, { run_id: "r1", query: "a" }, loaderOf({ html: fx("google-serp.html") }));
    expect(r.out.mode).toBe("personal");
  });
});

describe("browser_session_status cookie detection", () => {
  const ck = (name: string, domain: string, extra: any = {}) => ({ name, domain, ...extra });
  it("detects known login cookies, ignores others and expired", async () => {
    const db = openDb(":memory:");
    const cookies = [ck("reddit_session", ".reddit.com"), ck("c_user", ".facebook.com"), ck("auth_token", ".x.com", { expires: 1 }),
      ck("sessionid", ".instagram.com"), ck("li_at", ".www.linkedin.com"), ck("fr", ".facebook.com"), ck("PHPSESSID", "www.olx.in")];
    const r: any = await browserSessionStatus(db, undefined, async () => cookies);
    const by = Object.fromEntries(r.sessions.map((s: any) => [s.domain, s]));
    expect(by["reddit.com"].logged_in).toBe(true);
    expect(by["facebook.com"]).toMatchObject({ logged_in: true, evidence: ["c_user"] });
    expect(by["x.com"].logged_in).toBe(false);
    expect(by["instagram.com"].logged_in).toBe(true);
    expect(by["linkedin.com"].logged_in).toBe(true);
    expect(by["olx.in"].logged_in).toBe(true);
    expect(r.sessions).toHaveLength(6);
  });
  it("respects domains arg and never exposes values", async () => {
    const db = openDb(":memory:");
    const r: any = await browserSessionStatus(db, ["reddit.com"], async () => [{ name: "token_v2", domain: ".reddit.com", value: "SECRET" } as any]);
    expect(r.sessions).toEqual([{ domain: "reddit.com", logged_in: true, evidence: ["token_v2"] }]);
    expect(JSON.stringify(r)).not.toContain("SECRET");
  });
});

describe("focus safety", () => {
  it("personal mode browses headless (never pulls the user out of Claude) unless browser_headful is explicitly true", () => {
    const db = openDb(":memory:");
    const set = (k: string, v: unknown) => db.prepare("INSERT OR REPLACE INTO profile (key, value) VALUES (?, ?)").run(k, JSON.stringify(v));
    set("browser_mode", "personal");
    expect(wantHeadfulFor(db, "personal")).toBe(false);
    set("browser_headful", true);
    expect(wantHeadfulFor(db, "personal")).toBe(true);
  });
});
