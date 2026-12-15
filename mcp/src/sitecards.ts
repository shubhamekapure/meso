import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import type { DB } from "./db.js";
import { now } from "./db.js";
import { registrableDomain } from "./domain.js";

export type Card = Record<string, any> & { domain: string };

export function defaultCard(domain: string): Card {
  return { domain, name: domain, categories: [], cities: ["*"], tier: "http", login_required: false, trust: "medium", block_history: [], success_count: 0, fail_count: 0 };
}

export function getCardByDomain(db: DB, domain: string): Card | null {
  const r = db.prepare("SELECT data FROM site_cards WHERE domain=?").get(domain) as { data: string } | undefined;
  return r ? JSON.parse(r.data) : null;
}

export function saveCard(db: DB, c: Card) {
  db.prepare("INSERT INTO site_cards (domain, data) VALUES (?,?) ON CONFLICT(domain) DO UPDATE SET data=excluded.data").run(c.domain, JSON.stringify(c));
}

export function updateCard(db: DB, domainIn: string, patch: Record<string, any>): Card {
  const domain = registrableDomain(domainIn);
  const cur = getCardByDomain(db, domain) ?? defaultCard(domain);
  const { domain: _d, ...rest } = patch ?? {};
  const merged: Card = { ...cur, ...rest, domain };
  saveCard(db, merged);
  return merged;
}

export function queryCards(db: DB, q: { domain?: string; category?: string; city?: string }): Card[] {
  const rows = db.prepare("SELECT data FROM site_cards").all() as unknown as { data: string }[];
  let cards: Card[] = rows.map((r) => JSON.parse(r.data));
  if (q.domain) { const d = registrableDomain(q.domain); cards = cards.filter((c) => c.domain === d); }
  if (q.category) { const k = q.category.toLowerCase(); cards = cards.filter((c) => (c.categories ?? []).some((x: string) => x.toLowerCase() === k || x.toLowerCase().includes(k))); }
  if (q.city) { const k = q.city.toLowerCase(); cards = cards.filter((c) => !c.cities || c.cities.includes("*") || c.cities.some((x: string) => x.toLowerCase() === k)); }
  return cards;
}

/** Record an HTTP fetch outcome into the card's block history / counters. */
export function recordOutcome(db: DB, domain: string, blocked: string | null) {
  const c = getCardByDomain(db, domain) ?? defaultCard(domain);
  if (blocked) {
    c.fail_count = (c.fail_count ?? 0) + 1;
    c.block_history = [...(c.block_history ?? []), { at: now(), kind: blocked }].slice(-50);
  } else {
    c.success_count = (c.success_count ?? 0) + 1;
    c.last_verified = now();
  }
  saveCard(db, c);
}

export function loadSeeds(db: DB, seedPath?: string): number {
  const n = (db.prepare("SELECT COUNT(*) AS n FROM site_cards").get() as { n: number }).n;
  if (n > 0) return 0;
  const p = seedPath ?? resolve(dirname(fileURLToPath(import.meta.url)), "../seeds/site-cards.json");
  if (!existsSync(p)) return 0;
  try {
    const arr = JSON.parse(readFileSync(p, "utf8"));
    if (!Array.isArray(arr)) return 0;
    let k = 0;
    for (const c of arr) {
      if (!c?.domain) continue;
      saveCard(db, { ...defaultCard(c.domain), ...c, domain: registrableDomain(c.domain) });
      k++;
    }
    return k;
  } catch (e) {
    console.error("meso: seed load failed:", (e as Error).message);
    return 0;
  }
}
