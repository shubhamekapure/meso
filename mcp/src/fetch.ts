import type { DB } from "./db.js";
import { now } from "./db.js";
import { budgetCheck, runLimits } from "./budget.js";
import { registrableDomain } from "./domain.js";
import { classifyBlock, parsePage, type Blocked } from "./extract.js";
import { recordOutcome } from "./sitecards.js";

export const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const MIN_INTERVAL_MS = 2000;
const TIMEOUT_MS = 20000;

const lastHit = new Map<string, number>();
export const robotsCache = new Map<string, { rules: RobotRule[]; at: number }>();
export interface RobotRule { allow: boolean; path: string }

export async function throttle(domain: string, interval = MIN_INTERVAL_MS) {
  const prev = lastHit.get(domain) ?? 0;
  const wait = prev + interval - Date.now();
  lastHit.set(domain, Math.max(Date.now(), prev + interval)); // reserve slot (handles concurrent callers)
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
}

export function parseRobots(txt: string): RobotRule[] {
  const rules: RobotRule[] = [];
  let agents: string[] = [];
  let inRules = false;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    const i = line.indexOf(":");
    if (i < 0) continue;
    const k = line.slice(0, i).trim().toLowerCase();
    const v = line.slice(i + 1).trim();
    if (k === "user-agent") {
      if (inRules) { agents = []; inRules = false; }
      agents.push(v.toLowerCase());
    } else if (k === "allow" || k === "disallow") {
      inRules = true;
      if (agents.includes("*") && v) rules.push({ allow: k === "allow", path: v });
    }
  }
  return rules;
}

export function robotsAllows(rules: RobotRule[], pathAndQuery: string): boolean {
  let best: RobotRule | null = null;
  for (const r of rules) {
    const re = new RegExp("^" + r.path.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$"));
    if (re.test(pathAndQuery) && (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow))) best = r;
  }
  return !best || best.allow;
}

export async function robotsFor(origin: string): Promise<RobotRule[]> {
  const c = robotsCache.get(origin);
  if (c && Date.now() - c.at < 3600_000) return c.rules;
  let rules: RobotRule[] = [];
  try {
    await throttle(registrableDomain(origin));
    const r = await fetch(origin + "/robots.txt", { headers: { "user-agent": UA }, signal: AbortSignal.timeout(8000), redirect: "follow" });
    if (r.ok && /text|plain/i.test(r.headers.get("content-type") ?? "text/plain")) rules = parseRobots((await r.text()).slice(0, 500_000));
  } catch { /* unreachable robots => allow */ }
  robotsCache.set(origin, { rules, at: Date.now() });
  return rules;
}

export interface FetchOut {
  ok: boolean; status: number; final_url: string; blocked: Blocked; title: string; canonical: string | null;
  jsonld: any[]; embedded_json_keys: string[]; text: string; links: { href: string; text: string }[]; fetched_at: string;
  html?: string; tier?: "http" | "browser"; suggest_browser?: boolean;
}

/** True when a browser-tier retry is likely to help: blocked, or page looks JS-rendered (little text, many scripts). */
export function suggestBrowser(blocked: Blocked, textLen: number, scripts: number): boolean {
  if (blocked) return true;
  return textLen < 500 && scripts >= 5;
}

export const empty = (url: string, status: number, blocked: Blocked): FetchOut => ({
  ok: false, status, final_url: url, blocked, suggest_browser: blocked !== null, title: "", canonical: null, jsonld: [], embedded_json_keys: [], text: "", links: [], fetched_at: now(),
});

export async function rawGet(url: string): Promise<{ status: number; final_url: string; html: string; timeout?: boolean; network?: boolean }> {
  try {
    const r = await fetch(url, {
      headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8", "accept-language": "en-IN,en;q=0.9" },
      redirect: "follow", signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const html = (await r.text()).slice(0, 3_000_000);
    return { status: r.status, final_url: r.url || url, html };
  } catch (e: any) {
    const timeout = e?.name === "TimeoutError" || e?.name === "AbortError";
    return { status: 0, final_url: url, html: "", timeout, network: !timeout };
  }
}

export async function httpFetch(db: DB, a: { run_id: string; url: string; depth?: number }, keepHtml = false):
  Promise<{ error: { error: string; message: string } } | { out: FetchOut }> {
  if (!runLimits(db, a.run_id)) return { error: { error: "unknown_run", message: `No run ${a.run_id}` } };
  let u: URL;
  try { u = new URL(a.url); } catch { return { error: { error: "bad_url", message: "Invalid URL" } }; }
  const domain = registrableDomain(u.hostname);
  const log = (o: FetchOut) => {
    db.prepare("INSERT INTO fetch_log (run_id, domain, url, depth, status, blocked, at, tier) VALUES (?,?,?,?,?,?,?,?)")
      .run(a.run_id, domain, a.url, a.depth ?? 1, o.status, o.blocked, o.fetched_at, "http");
    recordOutcome(db, domain, o.blocked);
  };
  // robots.txt is checked BEFORE budget is recorded: a refused fetch consumes no site, page or Google slot.
  const rules = await robotsFor(u.origin);
  if (!robotsAllows(rules, u.pathname + u.search)) {
    const o = empty(a.url, 0, "forbidden");
    (o as any).robots_disallowed = true;
    o.suggest_browser = false; // robots.txt is honored by every tier
    log(o);
    return { out: o };
  }
  const chk = budgetCheck(db, { run_id: a.run_id, kind: "page", url: a.url, depth: a.depth ?? 1 });
  if (!chk.ok) return { error: { error: chk.error, message: chk.message } };
  if (!chk.allowed) return { error: { error: "budget_denied", message: chk.reason ?? "denied" } };
  await throttle(domain);
  const r = await rawGet(a.url);
  if (r.timeout || r.network) {
    const o = empty(a.url, 0, r.timeout ? "timeout" : "network");
    log(o);
    return { out: o };
  }
  const page = parsePage(r.html, r.final_url);
  const blocked = classifyBlock(r.status, r.html, page);
  const out: FetchOut = {
    ok: !blocked && r.status >= 200 && r.status < 400, status: r.status, final_url: r.final_url, blocked,
    title: page.title, canonical: page.canonical, jsonld: page.jsonld, embedded_json_keys: page.embedded_json_keys,
    text: page.text, links: page.links, fetched_at: now(),
  };
  if (keepHtml) out.html = r.html;
  out.suggest_browser = suggestBrowser(blocked, page.text.length, page.script_count ?? 0);
  log(out);
  return { out };
}
