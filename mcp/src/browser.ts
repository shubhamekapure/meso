// Browser tier: drives the user's installed Google Chrome (via puppeteer-core) on a dedicated meso profile.
// Read-only: it navigates and reads. It never fills forms, clicks, logs in or solves CAPTCHAs.
import { existsSync, lstatSync, mkdtempSync, readlinkSync, rmSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { parse } from "node-html-parser";
import type { DB } from "./db.js";
import { dataDir, now } from "./db.js";
import { budgetCheck, getProfile, refundUsage, runLimits } from "./budget.js";
import { registrableDomain } from "./domain.js";
import { classifyBlock, parsePage, type Blocked } from "./extract.js";
import { empty, robotsAllows, robotsFor, throttle, type FetchOut, type RobotRule } from "./fetch.js";
import { recordOutcome } from "./sitecards.js";

const NAV_TIMEOUT_MS = 30000;
const IDLE_MS = 5 * 60_000;
const LOGIN_IDLE_MS = 30 * 60_000;

export interface LoadOpts { wait_for: "load" | "networkidle"; scrolls: number }
export interface LoadResult { status: number; final_url: string; html: string; timeout?: boolean; network?: boolean }
/** Injectable page loader (tests mock this). */
export type PageLoader = (url: string, opts: LoadOpts) => Promise<LoadResult>;

// ---------- Chrome lifecycle ----------
export function chromePath(): string | null {
  const c = [process.env.MESO_CHROME_PATH,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe"];
  return c.find((p) => p && existsSync(p)) ?? null;
}

export const profileDir = () => join(dataDir(), "chrome-profile");

let browser: any = null;
let browserHeadful = false;
let browserTemp = false; // true when the running instance uses a throwaway profile (no saved logins)
let browserTempDir: string | null = null;
let launching: Promise<any> | null = null;
let launchingHeadful = false;
let idleTimer: NodeJS.Timeout | null = null;
let browserLang = "en";

export type Launcher = (headful: boolean, strict: boolean) => Promise<{ b: any; temp: boolean; tmpDir?: string }>;
let launcher: Launcher = (h, s) => launch(h, s);
/** Test hook: replace the Chrome launcher (null restores the real one) and reset module state. */
export function __setLauncher(l: Launcher | null) {
  launcher = l ?? ((h, s) => launch(h, s));
  browser = null; launching = null; browserTemp = false; browserTempDir = null; browserHeadful = false;
  if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
}

function armIdle(ms = IDLE_MS) {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = setTimeout(() => { void closeBrowser(); }, ms);
  idleTimer.unref?.();
}

function rmTemp(dir: string | null) {
  if (!dir) return;
  try { rmSync(dir, { recursive: true, force: true }); } catch { /* best effort */ }
}

export async function closeBrowser(): Promise<boolean> {
  if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
  const b = browser, tmp = browserTempDir;
  browser = null; launching = null; browserTempDir = null; browserTemp = false;
  if (!b) { rmTemp(tmp); return false; }
  try { await b.close(); } catch { /* already gone */ }
  rmTemp(tmp);
  return true;
}

export const PROFILE_LOCKED_MSG = "meso personal browser mode needs the main meso Chrome profile, but it is in use: close the other meso session or the visible login window, then retry.";

export type BrowserMode = "standard" | "personal";
export function browserMode(db: DB): BrowserMode { return getProfile(db, "browser_mode") === "personal" ? "personal" : "standard"; }

export const LOGIN_OPEN_MSG = "login_window_open: the meso login window is still open. Finish logging in, then call browser_close (or close the window), then retry.";

/** True when another live Chrome owns the profile dir (SingletonLock symlink "host-pid"). A lock left by a dead pid on this host is stale. */
export function profileLocked(dir: string): boolean {
  const lock = join(dir, "SingletonLock");
  try { lstatSync(lock); } catch { return false; }
  try {
    const m = /^(.*)-(\d+)$/.exec(readlinkSync(lock));
    if (m && m[1] === hostname()) {
      try { process.kill(Number(m[2]), 0); } catch (e: any) { if (e?.code === "ESRCH") return false; }
    }
  } catch { /* not a readable symlink: treat as locked */ }
  return true;
}

async function launch(headful: boolean, strict = false): Promise<{ b: any; temp: boolean; tmpDir?: string }> {
  const exe = chromePath();
  if (!exe) throw new Error("Google Chrome not found. Install Chrome or set MESO_CHROME_PATH.");
  const puppeteer: any = await import("puppeteer-core");
  const opts = (dir: string) => ({
    executablePath: exe, headless: !headful, userDataDir: dir, defaultViewport: headful ? null : { width: 1366, height: 900 },
    ignoreDefaultArgs: ["--enable-automation"],
    args: ["--no-first-run", "--no-default-browser-check", "--disable-blink-features=AutomationControlled", `--lang=${browserLang}`, ...(headful ? [] : ["--hide-scrollbars"])],
  });
  const pp = puppeteer.default ?? puppeteer;
  let b: any, temp = false, tmpDir: string | undefined;
  const useTemp = async (why: string) => {
    temp = true;
    tmpDir = mkdtempSync(join(tmpdir(), "meso-chrome-"));
    process.stderr.write(`meso: main Chrome profile unavailable (${why.slice(0, 120)}); using temporary profile ${tmpDir}\n`);
    b = await pp.launch(opts(tmpDir));
  };
  // Never launch against a locked profile: Chrome would hand the request to the running instance and could raise its window.
  if (profileLocked(profileDir())) {
    if (strict) throw new Error(PROFILE_LOCKED_MSG + " (profile lock present)");
    await useTemp("profile lock present");
  } else {
    try {
      b = await pp.launch(opts(profileDir()));
    } catch (e) {
      if (strict) throw new Error(PROFILE_LOCKED_MSG + ` (${String((e as Error).message).slice(0, 100)})`);
      await useTemp(String((e as Error).message));
    }
  }
  const myTmp = tmpDir;
  b.on("disconnected", () => { if (browser === b) { browser = null; launching = null; browserTempDir = null; browserTemp = false; } rmTemp(myTmp ?? null); });
  return { b, temp, tmpDir };
}

/** Pages that count as "the user is still using the window" (about:blank does not). */
async function openPageCount(b: any): Promise<number> {
  try { return (await b.pages()).filter((p: any) => { try { return p.url() !== "about:blank"; } catch { return true; } }).length; }
  catch { return 1; } // cannot tell: assume in use
}

export async function getBrowser(headful: boolean, force = false, strict = false) {
  for (;;) {
    if (launching) {
      // A launch is pending; it may be for a different mode. Wait, then re-run the mode checks.
      const sameMode = launchingHeadful === headful;
      try { await launching; } catch (e) { if (sameMode) throw e; }
      continue;
    }
    if (browser && browser.connected !== false) {
      // Strict (personal) mode must not run on a throwaway profile.
      const okProfile = !(strict && browserTemp);
      if (okProfile && browserHeadful === headful) return browser;
      // Never open background tabs in a visible window (that would pull the user out of Claude), and never
      // kill a login window the user may still be using. If the user closed every window (macOS keeps Chrome
      // alive), the guard is stale: close it and go on.
      if (browserHeadful && !headful && !force && (await openPageCount(browser)) > 0) throw new Error(LOGIN_OPEN_MSG);
      await closeBrowser();
      continue;
    }
    browser = null;
    launchingHeadful = headful;
    const p: Promise<any> = launcher(headful, strict).then(({ b, temp, tmpDir }) => {
      browser = b; browserHeadful = headful; browserTemp = temp; browserTempDir = tmpDir ?? null; return b;
    }).finally(() => { if (launching === p) launching = null; });
    launching = p;
    return p;
  }
}

export function wantHeadful(db: DB): boolean {
  return process.env.MESO_HEADFUL === "1" || getProfile(db, "browser_headful") === true;
}

/** Background browsing never takes focus from Claude: both modes run headless (new headless Chrome, same
 *  persistent profile, so logins from browser_login_window apply). A visible window only when explicitly asked. */
export function wantHeadfulFor(db: DB, _mode: BrowserMode): boolean {
  return wantHeadful(db);
}

/** Browser language: the profile's language (base tag when it is a plain "xx-YY" form), default "en". */
export function profileLang(db: DB): string {
  const l = getProfile(db, "language");
  return typeof l === "string" && /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(l) ? l : "en";
}
export function acceptLanguage(lang: string): string {
  const base = lang.split("-")[0];
  const parts = [lang];
  if (base !== lang) parts.push(base);
  if (base !== "en") parts.push("en");
  return parts.map((x, i) => (i ? `${x};q=${(1 - i * 0.1).toFixed(1)}` : x)).join(",");
}

export function makeChromeLoader(headful: boolean, personal = false, lang = "en"): PageLoader {
  return async (url, { wait_for, scrolls }) => {
    let page: any;
    try {
      browserLang = lang;
      const b = await getBrowser(headful, false, personal);
      armIdle(browserHeadful && !headful ? LOGIN_IDLE_MS : IDLE_MS);
      page = await b.newPage();
      page.on("dialog", (d: any) => { void d.dismiss().catch(() => {}); });
      const ua = (await b.userAgent()).replace(/HeadlessChrome/g, "Chrome");
      await page.setUserAgent(ua, { acceptLanguage: acceptLanguage(lang) } as any).catch(() => page.setUserAgent(ua));
      let status = 0;
      try {
        const resp = await page.goto(url, { waitUntil: wait_for === "networkidle" ? "networkidle2" : "load", timeout: NAV_TIMEOUT_MS });
        status = resp?.status() ?? 0;
      } catch (e: any) {
        if (e?.name === "TimeoutError" || /timeout/i.test(String(e?.message))) {
          // Partial content is still useful if the document started rendering.
          const html = await page.content().catch(() => "");
          if (html.length > 1000) return { status: 200, final_url: page.url() || url, html: html.slice(0, 3_000_000) };
          return { status: 0, final_url: url, html: "", timeout: true };
        }
        throw e;
      }
      for (let i = 0; i < scrolls; i++) {
        await page.evaluate("window.scrollBy(0, Math.max(600, window.innerHeight))");
        await new Promise((r) => setTimeout(r, 900));
      }
      const html: string = await page.content();
      return { status, final_url: page.url() || url, html: html.slice(0, 3_000_000) };
    } catch (e: any) {
      if (/Google Chrome not found|meso personal browser mode needs|login_window_open/.test(String(e?.message))) throw e;
      return { status: 0, final_url: url, html: "", network: true };
    } finally {
      try { await page?.close(); } catch { /* ignore */ }
    }
  };
}

export async function loginWindow(url: string): Promise<{ ok: true; url: string; note: string }> {
  const u = new URL(url);
  if (!/^https?:$/.test(u.protocol)) throw new Error("Only http(s) URLs");
  const b = await getBrowser(true, true, true);
  armIdle(LOGIN_IDLE_MS);
  const page = await b.newPage();
  page.goto(url, { waitUntil: "domcontentloaded", timeout: NAV_TIMEOUT_MS }).catch(() => {});
  return { ok: true, url, note: "A Chrome window is open on the meso profile. Log in yourself; meso never types credentials. The session is kept for later browser_open calls." };
}

// ---------- classification ----------
const LOGIN_PATH = /(^|\/)(login|log-in|signin|sign-in|sign_in|accounts\/login|checkpoint|authwall|auth)(\/|$|\.|\?)/i;

export function classifyBrowserPage(status: number, html: string, finalUrl: string, requestedUrl: string, page: { title: string; text: string }): Blocked {
  const base = classifyBlock(status, html, page);
  if (base) return base;
  let reqPath = "", finPath = "";
  try { reqPath = new URL(requestedUrl).pathname; finPath = new URL(finalUrl).pathname; } catch { /* ignore */ }
  if (status === 202 && page.text.length < 200) return "challenge"; // e.g. Amazon bot interstitial
  if (LOGIN_PATH.test(finPath) && !LOGIN_PATH.test(reqPath)) return "login_wall";
  const head = (page.title + " " + page.text.slice(0, 1500)).toLowerCase();
  const hasPassword = /type=["']?password/i.test(html);
  if (hasPassword && page.text.length < 2500 && /(log ?in|sign ?in)/.test(head)) return "login_wall";
  if (/(you must log in|log in to continue|sign in to continue|log in to see|login to view)/.test(head) && page.text.length < 2500) return "login_wall";
  return null;
}

// ---------- browser_open ----------
export interface OpenArgs {
  run_id: string; url: string; depth?: number; wait_for?: "load" | "networkidle"; scrolls?: number; kind?: "page" | "site_query";
}

export interface OpenOpts { skipThrottle?: boolean; robots?: (origin: string) => Promise<RobotRule[]> }
const lockedErr = (e: any) => {
  const m = String(e?.message);
  if (/meso personal browser mode needs/.test(m)) return { error: { error: "profile_locked", message: m } };
  if (/login_window_open/.test(m)) return { error: { error: "login_window_open", message: m } };
  return null;
};

export async function browserOpen(db: DB, a: OpenArgs, loader?: PageLoader, opts: OpenOpts = {}):
  Promise<{ error: { error: string; message: string } } | { out: FetchOut }> {
  let u: URL;
  try { u = new URL(a.url); } catch { return { error: { error: "bad_url", message: "Invalid URL" } }; }
  if (!/^https?:$/.test(u.protocol)) return { error: { error: "bad_url", message: "Only http(s) URLs" } };
  const kind = a.kind ?? "page";
  const depth = a.depth ?? 1;
  if (!runLimits(db, a.run_id)) return { error: { error: "unknown_run", message: `No run ${a.run_id}` } };
  const domain = registrableDomain(u.hostname);
  const mode = browserMode(db);
  const log = (o: FetchOut) => {
    db.prepare("INSERT INTO fetch_log (run_id, domain, url, depth, status, blocked, at, tier, mode) VALUES (?,?,?,?,?,?,?,?,?)")
      .run(a.run_id, domain, a.url, depth, o.status, o.blocked, o.fetched_at, "browser", mode);
    recordOutcome(db, domain, o.blocked);
  };
  const stamp = (o: FetchOut) => { o.tier = "browser"; (o as any).mode = mode; return o; };
  // Availability and robots are checked BEFORE budget is recorded: refused or unavailable actions consume nothing.
  if (!loader) {
    if (!chromePath()) return { error: { error: "chrome_not_found", message: "Google Chrome not found. Install Chrome or set MESO_CHROME_PATH." } };
    loader = makeChromeLoader(wantHeadfulFor(db, mode), mode === "personal", profileLang(db));
  }
  // Personal mode acts as the user's own browser: no robots.txt check. Budget, pacing and read-only rules still apply.
  if (mode !== "personal" && (!opts.skipThrottle || opts.robots)) {
    const rules = await (opts.robots ?? robotsFor)(u.origin);
    if (!robotsAllows(rules, u.pathname + u.search)) {
      const o = empty(a.url, 0, "forbidden"); (o as any).robots_disallowed = true; o.suggest_browser = false;
      log(stamp(o)); return { out: o };
    }
  }
  const chk = budgetCheck(db, { run_id: a.run_id, kind, url: a.url, depth });
  if (!chk.ok) return { error: { error: chk.error, message: chk.message } };
  if (!chk.allowed) return { error: { error: "budget_denied", message: chk.reason ?? "denied" } };
  const usageId = chk.usage_id;
  if (!opts.skipThrottle) await throttle(domain);
  const scrolls = Math.max(0, Math.min(3, Math.floor(a.scrolls ?? 0)));
  let r: LoadResult;
  try { r = await loader(a.url, { wait_for: a.wait_for ?? "load", scrolls }); } catch (e: any) { const l = lockedErr(e); if (l) { refundUsage(db, usageId); return l; } refundUsage(db, usageId); throw e; }
  if (r.timeout || r.network) {
    const o = stamp(empty(a.url, 0, r.timeout ? "timeout" : "network")); o.suggest_browser = false;
    log(o); return { out: o };
  }
  const page = parsePage(r.html, r.final_url);
  const blocked = classifyBrowserPage(r.status, r.html, r.final_url, a.url, page);
  const out: FetchOut = stamp({
    ok: !blocked && r.status >= 200 && r.status < 400, status: r.status, final_url: r.final_url, blocked,
    title: page.title, canonical: page.canonical, jsonld: page.jsonld, embedded_json_keys: page.embedded_json_keys,
    text: page.text, links: page.links, fetched_at: now(),
  });
  if (blocked === "login_wall") (out as any).login_hint = mode === "personal"
    ? `Login required: run browser_login_window for ${domain} once (the user logs in themselves; the session is kept in the meso profile).`
    : "Login required. Ask the user whether to call browser_login_window so they can log in themselves.";
  log(out);
  return { out };
}

// ---------- Google SERP ----------
export function unwrapGoogleUrl(href: string): string | null {
  if (!href) return null;
  let u: URL;
  try { u = new URL(href, "https://www.google.com"); } catch { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  if (/(^|\.)google\.[a-z.]+$/i.test(u.hostname)) {
    if (u.pathname === "/url") {
      const t = u.searchParams.get("q") || u.searchParams.get("url");
      if (t && /^https?:\/\//i.test(t)) return t;
    }
    return null; // internal Google link (search, maps, cache, accounts...); /goto is handled by parseGoogleSerp
  }
  return u.toString();
}

export interface SerpResult { title: string; url: string; snippet: string; goto?: string; url_approx?: boolean }
const SNIPPET_SEL = '.VwiC3b, [data-sncf], .lEBKkf, .st, div[style*="-webkit-line-clamp"]';

export function parseGoogleSerp(html: string): SerpResult[] {
  const root = parse(html, { blockTextElements: { script: true, style: true, noscript: true } });
  const out: SerpResult[] = [];
  const seen = new Set<string>();
  for (const h3 of root.querySelectorAll("h3")) {
    let a: any = h3.parentNode;
    while (a && a.tagName !== "A") a = a.parentNode;
    if (!a) a = h3.querySelector("a");
    const href = a?.getAttribute?.("href");
    let url = href ? unwrapGoogleUrl(href) : null;
    let goto: string | undefined;
    if (!url && href && /^\/goto\?/.test(href)) { goto = new URL(href, "https://www.google.com").toString(); url = goto; } // opaque redirect, resolved later
    if (!url || seen.has(url)) continue;
    const title = h3.text.replace(/\s+/g, " ").trim();
    if (!title) continue;
    // climb to the result container: first ancestor containing a snippet node
    let box: any = a, snippet = "";
    for (let i = 0; i < 6 && box?.parentNode; i++) {
      box = box.parentNode;
      const s = box.querySelector?.(SNIPPET_SEL);
      if (s) { snippet = s.text.replace(/\s+/g, " ").trim(); break; }
    }
    seen.add(url);
    const r: SerpResult = { title, url, snippet: snippet.slice(0, 400) };
    if (goto) {
      r.goto = goto;
      const cite = box?.querySelector?.("cite")?.text?.replace(/\s+/g, " ").trim().split(" ")[0];
      r.url = cite && /^https?:\/\//i.test(cite) ? cite : ""; r.url_approx = true; // fallback if /goto cannot be resolved
    }
    out.push(r);
  }
  return out;
}

export type GotoResolver = (gotoUrl: string) => Promise<string | null>;
/** Google's current SERP links results via opaque /goto?url=... redirects; a plain HTTP request reveals the real target in Location. */
export const resolveGoto: GotoResolver = async (u) => {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await fetch(u, { redirect: "manual", signal: AbortSignal.timeout(6000), headers: { "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36" } });
      let loc = r.headers.get("location");
      if (!loc) loc = (await r.text()).match(/<A HREF="(https?:\/\/[^"]+)"/i)?.[1] ?? null;
      if (loc && /^https?:\/\//i.test(loc) && !/(^|\.)google\./i.test(new URL(loc).hostname)) return loc;
    } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 1200));
  }
  return null;
};

export async function resolveSerp(results: SerpResult[], resolver: GotoResolver = resolveGoto, concurrency = 2): Promise<SerpResult[]> {
  let i = 0;
  const work = async () => {
    while (i < results.length) {
      const r = results[i++];
      if (!r.goto) continue;
      const t = await resolver(r.goto);
      await new Promise((x) => setTimeout(x, resolver === resolveGoto ? 300 : 0));
      if (t) { r.url = t; delete r.url_approx; }
      delete r.goto;
    }
  };
  await Promise.all(Array.from({ length: concurrency }, work));
  return results.filter((r) => r.url);
}

export type SerpStatus = "ok" | "consent" | "captcha" | "no_results";
export function classifyGoogle(finalUrl: string, html: string, resultCount: number): SerpStatus {
  let host = "", path = "";
  try { const u = new URL(finalUrl); host = u.hostname; path = u.pathname; } catch { /* ignore */ }
  const lower = html.toLowerCase();
  if (path.startsWith("/sorry") || /unusual traffic from your computer|g-recaptcha|id="captcha-form"|our systems have detected unusual traffic/.test(lower)) return "captcha";
  if (/^consent\./.test(host) || /before you continue to google|consent\.google\.com\/(save|m)/.test(lower)) return resultCount ? "ok" : "consent";
  return resultCount ? "ok" : "no_results";
}

/** Google gl/hl from the run's country (run location, profile country, cached IP lookup); gl is omitted when unknown. */
export function googleLocale(db: DB, runId: string): { gl: string | null; hl: string } {
  const cc = (v: unknown) => (typeof v === "string" && /^[A-Za-z]{2}$/.test(v.trim()) ? v.trim().toLowerCase() : null);
  let gl: string | null = null;
  try {
    const r = db.prepare("SELECT location FROM runs WHERE id=?").get(runId) as { location: string | null } | undefined;
    if (r?.location) gl = cc(JSON.parse(r.location)?.country);
  } catch { /* ignore */ }
  gl ??= cc(getProfile(db, "country"));
  if (!gl) {
    try {
      const row = db.prepare("SELECT data FROM location_cache WHERE key='ip'").get() as { data: string } | undefined;
      if (row) gl = cc(JSON.parse(row.data)?.country);
    } catch { /* ignore */ }
  }
  return { gl, hl: profileLang(db).split("-")[0] };
}

export async function browserSearchGoogle(db: DB, a: { run_id: string; query: string }, loader?: PageLoader, resolver?: GotoResolver):
  Promise<{ error: { error: string; message: string } } | { out: any }> {
  const mode = browserMode(db);
  if (!runLimits(db, a.run_id)) return { error: { error: "unknown_run", message: `No run ${a.run_id}` } };
  const { gl, hl } = googleLocale(db, a.run_id);
  const url = `https://www.google.com/search?q=${encodeURIComponent(a.query)}${gl ? `&gl=${gl}` : ""}&hl=${hl}`;
  // browser_search_google is a user-initiated search (like typing in the browser): robots.txt does not apply to it.
  if (!loader) {
    if (!chromePath()) return { error: { error: "chrome_not_found", message: "Google Chrome not found. Install Chrome or set MESO_CHROME_PATH." } };
    loader = makeChromeLoader(wantHeadfulFor(db, mode), mode === "personal", profileLang(db));
  }
  const chk = budgetCheck(db, { run_id: a.run_id, kind: "google_search", url });
  if (!chk.ok) return { error: { error: chk.error, message: chk.message } };
  if (!chk.allowed) return { error: { error: "budget_denied", message: chk.reason ?? "denied" } };
  const usageId = chk.usage_id;
  await throttle("google.com");
  let r: LoadResult;
  try { r = await loader(url, { wait_for: "load", scrolls: 0 }); } catch (e: any) { refundUsage(db, usageId); const l = lockedErr(e); if (l) return l; throw e; }
  const fetched_at = now();
  let blocked: Blocked = null, status: SerpStatus | "timeout" | "network" = "ok", results: SerpResult[] = [];
  if (r.timeout || r.network) { blocked = r.timeout ? "timeout" : "network"; status = blocked as any; }
  else {
    results = parseGoogleSerp(r.html);
    if (results.length) results = await resolveSerp(results, resolver);
    status = classifyGoogle(r.final_url, r.html, results.length);
    if (status === "captcha") blocked = "captcha"; else if (status === "consent") blocked = "consent";
  }
  db.prepare("INSERT INTO fetch_log (run_id, domain, url, depth, status, blocked, at, tier, mode) VALUES (?,?,?,?,?,?,?,?,?)")
    .run(a.run_id, "google.com", url, 1, r.status, blocked, fetched_at, "browser", mode);
  const msg = blocked === "captcha" ? "Google showed a CAPTCHA. meso does not solve CAPTCHAs; ask the user to open the search themselves or use another source."
    : blocked === "consent" ? "Google showed a consent page. Retry later or ask the user to accept consent once via browser_login_window."
    : undefined;
  return { out: { ok: !blocked, status: r.status, final_url: r.final_url || url, blocked, serp_status: status, results, tier: "browser", mode, fetched_at, ...(msg ? { message: msg } : {}) } };
}

// ---------- session status ----------
export interface CookieLite { name: string; domain: string; expires?: number; session?: boolean }
export const DEFAULT_STATUS_DOMAINS = ["reddit.com", "facebook.com", "x.com", "instagram.com", "linkedin.com", "olx.in"];
const LOGIN_COOKIES: Record<string, string[]> = {
  "reddit.com": ["reddit_session", "token_v2"], "facebook.com": ["c_user"], "x.com": ["auth_token"], "twitter.com": ["auth_token"],
  "instagram.com": ["sessionid"], "linkedin.com": ["li_at"],
};
const GENERIC_SESSION = /(session|sess|sid|token|auth|login)/i;

export function detectLogin(domain: string, cookies: CookieLite[]): { domain: string; logged_in: boolean; evidence: string[] } {
  const d = domain.toLowerCase().replace(/^www\./, "");
  const nowS = Date.now() / 1000;
  const mine = cookies.filter((c) => {
    const cd = c.domain.replace(/^\./, "").toLowerCase();
    return (cd === d || cd.endsWith("." + d)) && !(typeof c.expires === "number" && c.expires > 0 && c.expires < nowS);
  });
  const want = LOGIN_COOKIES[d];
  const hit = want ? mine.filter((c) => want.includes(c.name)) : mine.filter((c) => GENERIC_SESSION.test(c.name) || c.session === true);
  return { domain: d, logged_in: hit.length > 0, evidence: [...new Set(hit.map((c) => c.name))] }; // names only, never values
}

export async function browserSessionStatus(db: DB, domains?: string[], getCookies?: () => Promise<CookieLite[]>):
  Promise<{ ok: true; sessions: ReturnType<typeof detectLogin>[]; note: string } | { ok: false; error: string; message: string }> {
  let cookies: CookieLite[];
  try {
    if (getCookies) cookies = await getCookies();
    else {
      if (!chromePath()) return { ok: false, error: "chrome_not_found", message: "Google Chrome not found. Install Chrome or set MESO_CHROME_PATH." };
      // Read cookies from whatever meso browser is already open (including the login window); else start headless.
      const b = browser && browser.connected !== false && !browserTemp ? browser : await getBrowser(false, false, true);
      armIdle(browserHeadful ? LOGIN_IDLE_MS : IDLE_MS);
      cookies = typeof b.cookies === "function" ? await b.cookies() : await (async () => { const p = await b.newPage(); try { return await p.cookies(); } finally { await p.close().catch(() => {}); } })();
    }
  } catch (e: any) {
    const l = lockedErr(e); if (l) return { ok: false, ...l.error };
    return { ok: false, error: "browser_error", message: String(e?.message ?? e) };
  }
  const list = domains?.length ? domains : DEFAULT_STATUS_DOMAINS;
  return { ok: true, sessions: list.map((d) => detectLogin(d, cookies)), note: "Cookie names only; values are never read out. logged_in means a login cookie exists, not that it is still valid." };
}
