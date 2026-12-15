import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import type { DB } from "./db.js";
import { now } from "./db.js";
import { budgetCheck, budgetStatus, effectiveLimits, getProfile, runLimits } from "./budget.js";
import { registrableDomain } from "./domain.js";
import { extractJsonLdFromHtml, normalizeJsonLd } from "./extract.js";
import { httpFetch } from "./fetch.js";
import { browserOpen, browserSearchGoogle, browserSessionStatus, closeBrowser, loginWindow } from "./browser.js";
import { locate } from "./locate.js";
import { dedupeRun, exportRun, monitorDiff, putItems, queryItems, type Item } from "./results.js";
import { queryCards, updateCard } from "./sitecards.js";
import { normalizeUrl } from "./urls.js";
import { sourcePack, canonicalCity } from "./sourcepack.js";
import { scamSignals, piiMinimize, categoryCheck, purgePiiVault } from "./safety/index.js";

const PROFILE_KEYS = ["home_city", "home_area", "office_location", "radius_km", "budget", "currency", "language", "browser_headful", "browser_mode"] as const;
const PROFILE_DEFAULTS: Record<string, unknown> = { browser_mode: "standard", radius_km: 10, currency: "INR", language: "en-IN" };

/** Bounded number match: finds `price` among the numbers in text, normalising thousands separators (1,999 / 1,99,999 / 1 999). 999 never matches 1,999. */
export function textHasPrice(text: string, price: number): boolean {
  const re = /(?<!\d[.,]?)(\d{1,3}(?:,\d{2,3})+|\d+)(\.\d+)?(?![.,]?\d)/g;
  for (const m of text.matchAll(re)) {
    if (Math.abs(Number(m[1].replace(/,/g, "") + (m[2] ?? "")) - price) < 0.01) return true;
  }
  return false;
}

const reply = (o: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(o) }] });
const fail = (error: string, message: string) => reply({ ok: false, error, message });

export function createServer(db: DB) {
  const server = new McpServer({ name: "meso", version: "0.1.8" });
  const tool = (name: string, description: string, shape: z.ZodRawShape, fn: (a: any) => any) =>
    server.tool(name, description, shape, async (a: any) => {
      try { return reply(await fn(a)); } catch (e: any) { return fail("internal_error", String(e?.message ?? e)); }
    });

  try { purgePiiVault(db as any, 30); } catch { /* best effort */ }

  // ---- run & budget ----
  tool("run_start", "Start a run (one user query). Returns run_id, budget limits and resolved location.",
    { query: z.string(), city: z.string().optional() }, async ({ query, city }) => {
      const limits = effectiveLimits(db);
      const id = randomUUID().slice(0, 12);
      let location: any;
      if (city) location = { city, region: null, country: null, lat: null, lon: null, source: "profile", fetched_at: now() };
      else { const l = await locate(db); location = l.ok ? l.location : null; }
      db.prepare("INSERT INTO runs (id, query, city, location, limits, started_at) VALUES (?,?,?,?,?,?)")
        .run(id, query, location?.city ?? null, JSON.stringify(location), JSON.stringify(limits), now());
      return { ok: true, run_id: id, limits, location };
    });

  tool("budget_check", "Check and record budget for one navigation. Call once per actual action, before it.",
    { run_id: z.string(), kind: z.enum(["google_search", "site_query", "page"]), url: z.string(), depth: z.number().optional() },
    (a) => budgetCheck(db, a));

  tool("budget_status", "Current usage vs limits for a run.", { run_id: z.string() }, ({ run_id }) => {
    const s = budgetStatus(db, run_id);
    return s ? { ok: true, run_id, ...s } : { ok: false, error: "unknown_run", message: `No run ${run_id}` };
  });

  const runLog = (run_id: string) => {
    const limits = runLimits(db, run_id);
    if (!limits) return null;
    const rows = db.prepare("SELECT kind, domain, depth FROM budget_usage WHERE run_id=?").all(run_id) as unknown as { kind: string; domain: string; depth: number | null }[];
    const fl = db.prepare("SELECT domain, status, blocked, depth, tier FROM fetch_log WHERE run_id=?").all(run_id) as unknown as { domain: string; status: number; blocked: string | null; tier: string | null }[];
    const m = new Map<string, any>();
    let google = 0;
    for (const r of rows) {
      if (r.kind === "google_search") { google++; continue; }
      const s = m.get(r.domain) ?? { domain: r.domain, tier_used: "http", queries: 0, pages: 0, max_depth_reached: 0, outcome: "ok" };
      s.pages++; if (r.kind === "site_query") s.queries++;
      s.max_depth_reached = Math.max(s.max_depth_reached, r.depth ?? 1);
      m.set(r.domain, s);
    }
    for (const f of fl) {
      const s = m.get(f.domain); if (!s) continue;
      if (f.blocked) { s.blocked = f.blocked; s.outcome = "blocked"; }
    }
    for (const s of m.values()) {
      const mine = fl.filter((f) => f.domain === s.domain);
      if (!mine.length || mine.some((f) => f.tier === "browser")) s.tier_used = "browser"; // browser tier, or budgeted but not fetched by meso
    }
    const sources = [...m.values()];
    return {
      sources, google_searches_used: google,
      totals: { sites: sources.length, pages: rows.length, queries: sources.reduce((n, s) => n + s.queries, 0), results: queryItems(db, run_id).length },
      budget: budgetStatus(db, run_id),
    };
  };
  tool("run_log", "Coverage report for a run.", { run_id: z.string() }, ({ run_id }) => {
    const l = runLog(run_id);
    return l ? { ok: true, ...l } : { ok: false, error: "unknown_run", message: `No run ${run_id}` };
  });
  tool("run_finish", "Finish a run; returns final usage and coverage report.", { run_id: z.string(), summary: z.string().optional() }, ({ run_id, summary }) => {
    const l = runLog(run_id);
    if (!l) return { ok: false, error: "unknown_run", message: `No run ${run_id}` };
    db.prepare("UPDATE runs SET finished_at=?, summary=? WHERE id=?").run(now(), summary ?? null, run_id);
    return { ok: true, run_id, usage: l.budget, coverage: l };
  });

  // ---- location & profile ----
  tool("locate", "Resolve the user's city (profile home_city, then cached IP lookup, then IP lookup).",
    { refresh: z.boolean().optional() }, async ({ refresh }) => {
      const r = await locate(db, !!refresh);
      return r.ok ? { ok: true, ...r.location } : r;
    });
  tool("profile_get", "Get the user profile.", {}, () => {
    const rows = db.prepare("SELECT key, value FROM profile").all() as unknown as { key: string; value: string }[];
    const profile: Record<string, unknown> = { ...PROFILE_DEFAULTS };
    for (const r of rows) profile[r.key] = JSON.parse(r.value);
    profile.budget = effectiveLimits(db);
    return { ok: true, profile };
  });
  tool("profile_set", "Set a profile key: home_city, home_area, office_location, radius_km, budget, currency, language, browser_headful, browser_mode (\"standard\"|\"personal\"). Only set browser_headful when the user explicitly asks to watch the browser; it makes background browsing show a Chrome window.",
    { key: z.string(), value: z.any() }, ({ key, value }) => {
      if (!(PROFILE_KEYS as readonly string[]).includes(key)) return { ok: false, error: "bad_key", message: `Allowed keys: ${PROFILE_KEYS.join(", ")}` };
      if (key === "browser_mode" && value !== null && value !== "" && value !== "standard" && value !== "personal")
        return { ok: false, error: "bad_value", message: 'browser_mode must be "standard" or "personal"' };
      if (key === "browser_headful" && value !== null && value !== "" && typeof value !== "boolean")
        return { ok: false, error: "bad_value", message: "browser_headful must be true or false" };
      if (value === null || value === "") db.prepare("DELETE FROM profile WHERE key=?").run(key);
      else db.prepare("INSERT INTO profile (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(key, JSON.stringify(value));
      return { ok: true, key, value: getProfile(db, key) ?? null };
    });

  // ---- fetching ----
  tool("http_fetch", "Polite HTTP fetch with budget, robots.txt, block detection and structured extraction.",
    { run_id: z.string(), url: z.string(), depth: z.number().optional() }, async (a) => {
      const r = await httpFetch(db, a);
      if ("error" in r) return { ok: false, ...r.error };
      const { ok, ...rest } = r.out;
      return { ok: true, fetch_ok: ok, ...rest };
    });

  // ---- browser tier (own Chrome, dedicated profile; read-only) ----
  tool("browser_open", "Open a URL in meso's own headless Chrome (for JS-heavy or bot-protected pages). Same budget and result shape as http_fetch, plus tier:\"browser\". Read-only.",
    { run_id: z.string(), url: z.string(), depth: z.number().optional(), wait_for: z.enum(["load", "networkidle"]).optional(),
      scrolls: z.number().min(0).max(3).optional(), kind: z.enum(["page", "site_query"]).optional() }, async (a) => {
      const r = await browserOpen(db, a);
      if ("error" in r) return { ok: false, ...r.error };
      const { ok, ...rest } = r.out;
      return { ok: true, fetch_ok: ok, ...rest };
    });
  tool("browser_search_google", "Google search (first page only) via meso's Chrome; a user-initiated search, so robots.txt does not apply. Returns organic results with real target URLs. Never solves CAPTCHAs.",
    { run_id: z.string(), query: z.string() }, async (a) => {
      const r = await browserSearchGoogle(db, a);
      return "error" in r ? { ok: false, ...r.error } : r.out;
    });
  tool("browser_login_window", "Open a VISIBLE Chrome window on meso's profile so the user can log in themselves. Returns immediately; never types credentials.",
    { url: z.string() }, async ({ url }) => {
      try { return await loginWindow(url); } catch (e: any) { return { ok: false, error: "browser_error", message: String(e?.message ?? e) }; }
    });
  tool("browser_session_status", "Report which sites the meso Chrome profile looks logged in to (login-cookie names only, never values). Default domains: reddit.com, facebook.com, x.com, instagram.com, linkedin.com, olx.in.",
    { domains: z.array(z.string()).optional() }, ({ domains }) => browserSessionStatus(db, domains));
  tool("browser_close", "Close meso's Chrome instance. Call it to finish logging in after browser_login_window (it also closes itself after 5 minutes idle, 30 for the login window).", {}, async () => ({ ok: true, closed: await closeBrowser() }));

  tool("extract_jsonld", "Extract normalized Product/Offer/Event/Place/ItemList objects from HTML or a URL.",
    { html: z.string().optional(), url: z.string().optional(), run_id: z.string().optional() }, async ({ html, url, run_id }) => {
      if (html) return { ok: true, items: extractJsonLdFromHtml(html) };
      if (!url) return { ok: false, error: "bad_args", message: "Provide html or url" };
      if (!run_id) return { ok: false, error: "bad_args", message: "run_id required when fetching a url (budget)" };
      const r = await httpFetch(db, { run_id, url, depth: 2 });
      if ("error" in r) return { ok: false, ...r.error };
      return { ok: true, blocked: r.out.blocked, items: normalizeJsonLd(r.out.jsonld) };
    });

  // ---- URLs ----
  tool("url_normalize", "Strip tracking params; canonicalise Amazon /dp/ASIN.", { url: z.string() }, ({ url }) => {
    try { return { ok: true, ...normalizeUrl(url) }; } catch { return { ok: false, error: "bad_url", message: "Invalid URL" }; }
  });

  tool("url_verify", "Re-fetch a URL and check it still resolves and matches expected title/price (counts against budget).",
    { run_id: z.string(), url: z.string(), depth: z.number().optional(),
      expect: z.object({ title_contains: z.string().optional(), price: z.number().optional(), currency: z.string().optional() }).optional() },
    async ({ run_id, url, depth, expect }) => {
      const r = await httpFetch(db, { run_id, url, depth: depth ?? 2 });
      if ("error" in r) return { ok: false, ...r.error };
      const o = r.out;
      const matches: { title?: boolean; price?: boolean } = {};
      if (expect?.title_contains) matches.title = (o.title + " " + o.text.slice(0, 5000)).toLowerCase().includes(expect.title_contains.toLowerCase());
      if (expect?.price !== undefined) {
        const offers = normalizeJsonLd(o.jsonld).flatMap((n: any) => (n.type === "Product" ? n.offers ?? [] : n.type === "Offer" ? [n] : []));
        const cur = expect.currency?.toUpperCase();
        let ok = offers.some((f: any) => typeof f.price === "number" && Math.abs(f.price - expect.price!) < 0.01 && (!cur || !f.currency || f.currency.toUpperCase() === cur));
        if (!ok && !offers.length) ok = textHasPrice(o.text, expect.price);
        matches.price = ok;
      }
      return { ok: true, status: o.status, final_url: o.final_url, blocked: o.blocked, matches, checked_at: o.fetched_at };
    });

  // ---- site memory ----
  tool("site_card_get", "Get site cards by domain, category and/or city.",
    { domain: z.string().optional(), category: z.string().optional(), city: z.string().optional() },
    (q) => ({ ok: true, cards: queryCards(db, q) }));
  tool("site_card_update", "Merge fields into a site card (creates it if missing).",
    { domain: z.string(), patch: z.record(z.string(), z.any()) }, ({ domain, patch }) => ({ ok: true, card: updateCard(db, domain, patch) }));

  // ---- results ----
  const itemSchema = z.object({
    source_url: z.string(), source_domain: z.string().optional(), title: z.string(), entity_type: z.string(),
    fields: z.record(z.string(), z.any()).default({}), evidence: z.string().default(""), fetched_at: z.string().optional(),
    verified: z.boolean().optional(), flags: z.array(z.string()).optional(), score: z.number().optional(),
  });
  tool("results_put", "Store result items (fields are PII-minimized first).", { run_id: z.string(), items: z.array(itemSchema) }, async ({ run_id, items }) => {
    if (!runLimits(db, run_id)) return { ok: false, error: "unknown_run", message: `No run ${run_id}` };
    const prepared: Item[] = [];
    for (const it of items as any[]) {
      let fields = it.fields ?? {};
      try { const m: any = piiMinimize(fields, { db: db as any }); fields = m ?? fields; } catch { /* keep */ }
      prepared.push({ ...it, fields, source_domain: it.source_domain ?? registrableDomain(it.source_url), fetched_at: it.fetched_at ?? now() });
    }
    return { ok: true, ids: putItems(db, run_id, prepared) };
  });
  tool("results_query", "List stored (non-merged) items for a run.", { run_id: z.string() }, ({ run_id }) => ({ ok: true, items: queryItems(db, run_id) }));
  tool("dedupe", "Merge duplicate items in a run.", { run_id: z.string() }, ({ run_id }) => ({ ok: true, ...dedupeRun(db, run_id) }));
  tool("export", "Export run results to md/csv/json under the data dir.", { run_id: z.string(), format: z.enum(["md", "csv", "json"]) },
    ({ run_id, format }) => ({ ok: true, path: exportRun(db, run_id, format) }));

  // ---- safety ----
  tool("scam_signals", "Score text for scam signals.", { text: z.string(), meta: z.object({
    price: z.number().optional(), baseline_price: z.number().optional(), account_age_days: z.number().optional(),
    platform: z.string().optional(), category: z.string().optional() }).optional() }, async (a) => ({ ok: true, ...(await scamSignals(a)) }));
  tool("pii_minimize", "Redact phone/email/UPI/Aadhaar/PAN from a record.", { record: z.record(z.string(), z.any()), reveal: z.boolean().optional() },
    async ({ record, reveal }) => { const r: any = await piiMinimize(record, { reveal, db: db as any }); return { ok: true, record: r }; });
  tool("category_check", "Check whether a request is in an off-limits category.", { text: z.string() }, async ({ text }) => ({ ok: true, ...(await categoryCheck(text)) }));

  // ---- source planning ----
  tool("source_pack", "Deterministic source plan: mandatory and recommended sites with ready-to-open search URLs for a query and intent.",
    { query: z.string(), intent: z.enum(["buy-catalog", "compare", "p2p-listing", "rentals", "flatmates", "event", "place-service", "person-match", "information", "other"]), city: z.string().optional(), country: z.string().optional() },
    (a) => {
      let country = a.country;
      if (!country && a.city && canonicalCity(a.city)) country = "IN";
      if (!country) {
        try {
          const row = db.prepare("SELECT data FROM location_cache WHERE key='ip'").get() as { data: string } | undefined;
          const c = row ? JSON.parse(row.data)?.country : null;
          if (typeof c === "string") country = c;
        } catch { /* ignore */ }
      }
      return sourcePack({ ...a, country: country || "IN" });
    });

  // ---- monitors ----
  tool("monitor_add", "Create or replace a monitor.", { name: z.string(), query: z.string(), spec: z.record(z.string(), z.any()).optional() }, ({ name, query, spec }) => {
    db.prepare("INSERT INTO monitors (name, query, spec, created_at) VALUES (?,?,?,?) ON CONFLICT(name) DO UPDATE SET query=excluded.query, spec=excluded.spec").run(name, query, JSON.stringify(spec ?? {}), now());
    return { ok: true, name };
  });
  tool("monitor_list", "List monitors.", {}, () => ({ ok: true, monitors: (db.prepare("SELECT name, query, spec, created_at FROM monitors").all() as any[]).map((m) => ({ ...m, spec: JSON.parse(m.spec ?? "{}") })) }));
  tool("monitor_remove", "Remove a monitor.", { name: z.string() }, ({ name }) => {
    db.prepare("DELETE FROM monitor_runs WHERE name=?").run(name);
    const r = db.prepare("DELETE FROM monitors WHERE name=?").run(name);
    return { ok: true, removed: Number(r.changes) > 0 };
  });
  tool("monitor_diff", "Compare this run's results with the monitor's previous run.", { name: z.string(), run_id: z.string() }, ({ name, run_id }) => {
    const d = monitorDiff(db, name, run_id);
    return d ? { ok: true, ...d } : { ok: false, error: "unknown_monitor", message: `No monitor ${name}` };
  });

  return server;
}
