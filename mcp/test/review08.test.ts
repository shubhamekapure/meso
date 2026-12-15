import { describe, it, expect, afterEach } from "vitest";
import { existsSync, mkdtempSync, symlinkSync, rmSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { openDb } from "../src/db.js";
import { budgetCheck, DEFAULT_LIMITS } from "../src/budget.js";
import { __setLauncher, acceptLanguage, browserOpen, browserSearchGoogle, closeBrowser, getBrowser, googleLocale, LOGIN_OPEN_MSG, profileLocked, type PageLoader } from "../src/browser.js";
import { httpFetch, robotsCache } from "../src/fetch.js";
import { exportRun } from "../src/results.js";
import { sourcePack } from "../src/sourcepack.js";
import { textHasPrice } from "../src/server.js";

const newRun = (db: any, id = "r1", limits: any = DEFAULT_LIMITS, location: any = null) =>
  db.prepare("INSERT INTO runs (id, query, limits, location, started_at) VALUES (?,?,?,?,?)").run(id, "q", JSON.stringify(limits), location ? JSON.stringify(location) : null, "now");
const nowait = { skipThrottle: true };
const count = (db: any) => (db.prepare("SELECT COUNT(*) AS n FROM budget_usage").get() as any).n;

function fakeBrowser(urls: string[], log: string[], tag: string, tmpDir?: string) {
  const b: any = {
    connected: true, closed: false,
    pages: async () => urls.map((u) => ({ url: () => u })),
    close: async () => { b.connected = false; b.closed = true; log.push("close:" + tag); },
    on: () => {},
  };
  return b;
}

afterEach(async () => { await closeBrowser(); __setLauncher(null); });

describe("browser lifecycle", () => {
  it("headless request after the user closed the login window relaunches headless", async () => {
    const log: string[] = [];
    let n = 0;
    __setLauncher(async (headful) => { log.push(`launch:${headful}`); return { b: fakeBrowser(headful && n++ === 0 ? [] : [], log, String(n)), temp: false }; });
    await getBrowser(true, true, true);
    const b = await getBrowser(false);
    expect(log).toEqual(["launch:true", "close:1", "launch:false"]);
    expect(b.connected).toBe(true);
  });
  it("only about:blank counts as closed", async () => {
    const log: string[] = [];
    __setLauncher(async (headful) => ({ b: fakeBrowser(headful ? ["about:blank"] : [], log, String(headful)), temp: false }));
    await getBrowser(true, true, true);
    await getBrowser(false);
    expect(log).toContain("close:true");
  });
  it("throws LOGIN_OPEN_MSG while the login window has a page", async () => {
    __setLauncher(async (headful) => ({ b: fakeBrowser(headful ? ["https://facebook.com/"] : [], [], "x"), temp: false }));
    await getBrowser(true, true, true);
    await expect(getBrowser(false)).rejects.toThrow(LOGIN_OPEN_MSG);
  });
  it("a pending launch in another mode is awaited, then mode logic re-runs", async () => {
    const log: string[] = [];
    __setLauncher(async (headful) => { log.push(`launch:${headful}`); await new Promise((r) => setTimeout(r, 30)); return { b: fakeBrowser([], log, String(headful)), temp: false }; });
    const [a, b] = await Promise.all([getBrowser(true, true, true), getBrowser(false)]);
    expect(log).toEqual(["launch:true", "close:true", "launch:false"]);
    expect(a.closed).toBe(true);
    expect(b.closed).toBe(false);
  });
  it("temp profile is deleted on close", async () => {
    const dir = mkdtempSync(join(tmpdir(), "meso-test-"));
    __setLauncher(async () => ({ b: fakeBrowser([], [], "t"), temp: true, tmpDir: dir }));
    await getBrowser(false);
    expect(existsSync(dir)).toBe(true);
    await closeBrowser();
    expect(existsSync(dir)).toBe(false);
  });
});

describe("profile lock", () => {
  const mk = () => mkdtempSync(join(tmpdir(), "meso-lock-"));
  it("no lock -> unlocked; live pid on this host -> locked; dead pid -> stale; other host -> locked", () => {
    const d = mk();
    expect(profileLocked(d)).toBe(false);
    symlinkSync(`${hostname()}-${process.pid}`, join(d, "SingletonLock"));
    expect(profileLocked(d)).toBe(true);
    rmSync(join(d, "SingletonLock"));
    symlinkSync(`${hostname()}-999999999`, join(d, "SingletonLock"));
    expect(profileLocked(d)).toBe(false);
    rmSync(join(d, "SingletonLock"));
    symlinkSync(`otherhost-1`, join(d, "SingletonLock"));
    expect(profileLocked(d)).toBe(true);
  });
  it("dangling symlink still counts (lstat)", () => {
    const d = mk();
    symlinkSync(`otherhost-12345`, join(d, "SingletonLock"));
    expect(profileLocked(d)).toBe(true);
  });
});

describe("budget is not consumed by refused or unavailable actions", () => {
  it("browser_open refunds on login_window_open and profile_locked", async () => {
    const db = openDb(":memory:"); newRun(db);
    const l1: PageLoader = async () => { throw new Error(LOGIN_OPEN_MSG); };
    const r: any = await browserOpen(db, { run_id: "r1", url: "https://shop.in/a" }, l1, nowait);
    expect(r.error.error).toBe("login_window_open");
    const l2: PageLoader = async () => { throw new Error("meso personal browser mode needs the main profile"); };
    const r2: any = await browserOpen(db, { run_id: "r1", url: "https://shop.in/a" }, l2, nowait);
    expect(r2.error.error).toBe("profile_locked");
    expect(count(db)).toBe(0);
  });
  it("browser_open robots denial consumes nothing", async () => {
    const db = openDb(":memory:"); newRun(db);
    const r: any = await browserOpen(db, { run_id: "r1", url: "https://shop.in/private" }, async () => ({ status: 200, final_url: "x", html: "" }),
      { skipThrottle: true, robots: async () => [{ allow: false, path: "/private" }] });
    expect(r.out.robots_disallowed).toBe(true);
    expect(count(db)).toBe(0);
  });
  it("http_fetch robots denial consumes nothing", async () => {
    const db = openDb(":memory:"); newRun(db);
    robotsCache.set("https://shop.in", { rules: [{ allow: false, path: "/" }], at: Date.now() });
    const r: any = await httpFetch(db, { run_id: "r1", url: "https://shop.in/x" });
    expect(r.out.robots_disallowed).toBe(true);
    expect(count(db)).toBe(0);
  });
  it("browser_search_google refunds when the browser is locked", async () => {
    const db = openDb(":memory:"); newRun(db);
    const r: any = await browserSearchGoogle(db, { run_id: "r1", query: "x" }, async () => { throw new Error(LOGIN_OPEN_MSG); });
    expect(r.error.error).toBe("login_window_open");
    expect(count(db)).toBe(0);
  });
});

describe("google limit", () => {
  it("google search URLs as page/site_query are rejected, not counted as sites", () => {
    const db = openDb(":memory:"); newRun(db);
    for (const kind of ["page", "site_query"] as const) {
      const r: any = budgetCheck(db, { run_id: "r1", kind, url: "https://www.google.com/search?q=a+site:olx.in" });
      expect(r.allowed).toBe(false);
      expect(r.reason).toMatch(/browser_search_google/);
    }
    expect((budgetCheck(db, { run_id: "r1", kind: "page", url: "https://www.google.co.in/search?q=x" }) as any).allowed).toBe(false);
    expect((budgetCheck(db, { run_id: "r1", kind: "page", url: "https://www.google.com/maps/place/x" }) as any).allowed).toBe(true);
    expect(count(db)).toBe(1);
  });
  it("source_pack never emits google search URLs as site URLs", () => {
    const p = sourcePack({ query: "site:unknownshop.example sofa", intent: "buy-catalog", city: "Pune", country: "IN" });
    const urls = [...p.mandatory, ...p.recommended].flatMap((s) => s.urls);
    expect(urls.some((u) => /google\.[a-z.]+\/search/.test(u))).toBe(false);
  });
  it("gl/hl derive from the run country and profile language; gl omitted when unknown", () => {
    const db = openDb(":memory:");
    newRun(db, "a", DEFAULT_LIMITS, { country: "US" }); newRun(db, "b");
    expect(googleLocale(db, "a")).toEqual({ gl: "us", hl: "en" });
    expect(googleLocale(db, "b")).toEqual({ gl: null, hl: "en" });
    db.prepare("INSERT INTO profile (key, value) VALUES ('language', ?)").run(JSON.stringify("hi-IN"));
    expect(googleLocale(db, "b").hl).toBe("hi");
  });
  it("google URL has no hard-coded en-IN", async () => {
    const db = openDb(":memory:"); newRun(db);
    let seen = "";
    await browserSearchGoogle(db, { run_id: "r1", query: "x" }, async (u) => { seen = u; return { status: 200, final_url: u, html: "" }; });
    expect(seen).not.toMatch(/gl=in|en-IN/);
    expect(acceptLanguage("en")).toBe("en");
    expect(acceptLanguage("hi-IN")).toBe("hi-IN,hi;q=0.9,en;q=0.8");
  });
});

describe("price matching", () => {
  it("bounded match with thousands separators", () => {
    expect(textHasPrice("Price Rs. 1,999 only", 999)).toBe(false);
    expect(textHasPrice("Price 59,999", 999)).toBe(false);
    expect(textHasPrice("Price 1,999", 1999)).toBe(true);
    expect(textHasPrice("MRP 1999.00", 1999)).toBe(true);
    expect(textHasPrice("1,99,999", 199999)).toBe(true);
    expect(textHasPrice("was 1,999 now 999.", 999)).toBe(true);
    expect(textHasPrice("Rs.999", 999)).toBe(true);
    expect(textHasPrice("1999", 999)).toBe(false);
  });
});

describe("export run_id validation", () => {
  it("rejects path traversal", () => {
    const db = openDb(":memory:");
    expect(() => exportRun(db, "../evil", "json")).toThrow(/invalid run_id/);
    expect(() => exportRun(db, "a/b", "md")).toThrow();
  });
});
