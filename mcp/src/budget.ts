import type { DB } from "./db.js";
import { now } from "./db.js";
import { registrableDomain } from "./domain.js";

export interface Limits {
  google_searches: number; sites: number; queries_per_site: number;
  max_depth: number; pages_per_site: number; pages_per_run: number;
}
export const DEFAULT_LIMITS: Limits = {
  google_searches: 2, sites: 5, queries_per_site: 4, max_depth: 4, pages_per_site: 25, pages_per_run: 120,
};
export type Kind = "google_search" | "site_query" | "page";

export function getProfile(db: DB, key: string): unknown {
  const r = db.prepare("SELECT value FROM profile WHERE key=?").get(key) as { value: string } | undefined;
  return r ? JSON.parse(r.value) : undefined;
}

export function effectiveLimits(db: DB): Limits {
  const o = getProfile(db, "budget");
  const out = { ...DEFAULT_LIMITS };
  if (o && typeof o === "object") {
    for (const k of Object.keys(out) as (keyof Limits)[]) {
      const v = (o as any)[k];
      if (typeof v === "number" && Number.isFinite(v) && v >= 0) out[k] = v;
    }
  }
  return out;
}

export function runLimits(db: DB, runId: string): Limits | null {
  const r = db.prepare("SELECT limits FROM runs WHERE id=?").get(runId) as { limits: string } | undefined;
  return r ? { ...DEFAULT_LIMITS, ...JSON.parse(r.limits) } : null;
}

interface Row { kind: string; domain: string | null; depth: number | null }

export function usage(db: DB, runId: string) {
  const rows = db.prepare("SELECT kind, domain, depth FROM budget_usage WHERE run_id=?").all(runId) as unknown as Row[];
  const sites = new Map<string, { queries: number; pages: number; max_depth: number }>();
  let google = 0, pages = 0;
  for (const r of rows) {
    if (r.kind === "google_search") { google++; pages++; continue; }
    const d = r.domain ?? "";
    const s = sites.get(d) ?? { queries: 0, pages: 0, max_depth: 0 };
    s.pages++; pages++;
    if (r.kind === "site_query") s.queries++;
    s.max_depth = Math.max(s.max_depth, r.depth ?? 1);
    sites.set(d, s);
  }
  return { google_searches: google, sites, pages_per_run: pages };
}

export function remaining(db: DB, runId: string, limits: Limits, domain?: string) {
  const u = usage(db, runId);
  const s = domain ? u.sites.get(domain) : undefined;
  return {
    google_searches: Math.max(0, limits.google_searches - u.google_searches),
    sites: Math.max(0, limits.sites - u.sites.size),
    pages_per_run: Math.max(0, limits.pages_per_run - u.pages_per_run),
    ...(domain ? {
      queries_this_site: Math.max(0, limits.queries_per_site - (s?.queries ?? 0)),
      pages_this_site: Math.max(0, limits.pages_per_site - (s?.pages ?? 0)),
    } : {}),
  };
}

function hasPagingParam(url: string): string | null {
  try {
    const u = new URL(url);
    const start = u.searchParams.get("start");
    if (start !== null && Number(start) > 0) return "start";
    for (const k of ["page", "p", "pg", "num_page"]) {
      const v = u.searchParams.get(k);
      if (v !== null && /^\d+$/.test(v) && Number(v) > 1) return k;
    }
    const ijn = u.searchParams.get("ijn");
    if (ijn && Number(ijn) > 0) return "ijn";
    return null;
  } catch { return null; }
}

export interface CheckArgs { run_id: string; kind: Kind; url: string; depth?: number }

export function budgetCheck(db: DB, a: CheckArgs):
  | { ok: false; error: string; message: string }
  | { ok: true; allowed: boolean; reason?: string; usage_id?: number; remaining: ReturnType<typeof remaining> } {
  const limits = runLimits(db, a.run_id);
  if (!limits) return { ok: false, error: "unknown_run", message: `No run ${a.run_id}` };
  let url: URL;
  try { url = new URL(a.url); } catch { return { ok: false, error: "bad_url", message: "Invalid URL" }; }
  const domain = registrableDomain(url.hostname);
  const depth = a.kind === "site_query" ? 1 : a.depth ?? 1; // site_query is always a depth-1 load
  const deny = (reason: string) => ({ ok: true as const, allowed: false, reason, remaining: remaining(db, a.run_id, limits, a.kind === "google_search" ? undefined : domain) });
  const u = usage(db, a.run_id);

  if (a.kind !== "google_search" && isGoogleSearchUrl(url))
    return deny("Google search URLs cannot be opened as pages; use browser_search_google (counts against google_searches)");

  if (a.kind === "google_search") {
    const p = hasPagingParam(a.url);
    if (p) return deny(`google_search is first page only (paging param '${p}' rejected)`);
    if (u.google_searches >= limits.google_searches) return deny(`google_searches limit reached (${limits.google_searches})`);
    if (u.pages_per_run >= limits.pages_per_run) return deny(`pages_per_run limit reached (${limits.pages_per_run})`);
  } else {
    if (!Number.isInteger(depth) || depth < 1) return deny("depth must be an integer 1-4");
    if (depth > limits.max_depth) return deny(`depth ${depth} exceeds max_depth ${limits.max_depth}`);
    const s = u.sites.get(domain);
    if (!s && u.sites.size >= limits.sites) return deny(`sites limit reached (${limits.sites}); cannot open new site ${domain}`);
    if (a.kind === "site_query" && (s?.queries ?? 0) >= limits.queries_per_site) return deny(`queries_per_site limit reached for ${domain} (${limits.queries_per_site})`);
    if ((s?.pages ?? 0) >= limits.pages_per_site) return deny(`pages_per_site limit reached for ${domain} (${limits.pages_per_site})`);
    if (u.pages_per_run >= limits.pages_per_run) return deny(`pages_per_run limit reached (${limits.pages_per_run})`);
  }
  const ins = db.prepare("INSERT INTO budget_usage (run_id, kind, domain, url, depth, at) VALUES (?,?,?,?,?,?)")
    .run(a.run_id, a.kind, a.kind === "google_search" ? "google" : domain, a.url, a.kind === "google_search" ? null : depth, now());
  return { ok: true, allowed: true, usage_id: Number(ins.lastInsertRowid), remaining: remaining(db, a.run_id, limits, a.kind === "google_search" ? undefined : domain) };
}

/** Undo a recorded usage row (the action could not run: browser unavailable, login window open, ...). */
export function refundUsage(db: DB, id: number | undefined): void {
  if (id !== undefined) db.prepare("DELETE FROM budget_usage WHERE id=?").run(id);
}

export function isGoogleSearchUrl(url: URL): boolean {
  return /(^|\.)google\.[a-z.]+$/i.test(url.hostname) && /^\/search\/?$/.test(url.pathname);
}

export function budgetStatus(db: DB, runId: string) {
  const limits = runLimits(db, runId);
  if (!limits) return null;
  const u = usage(db, runId);
  return {
    limits,
    used: {
      google_searches: u.google_searches,
      sites: u.sites.size,
      pages_per_run: u.pages_per_run,
      per_site: Object.fromEntries([...u.sites].map(([d, s]) => [d, s])),
    },
    remaining: remaining(db, runId, limits),
  };
}
