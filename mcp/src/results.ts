import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { DB } from "./db.js";
import { dataDir, now } from "./db.js";
import { normalizeUrl } from "./urls.js";

export interface Item {
  source_url: string; source_domain: string; title: string; entity_type: string; fields: Record<string, any>;
  evidence: string; fetched_at: string; verified?: boolean; flags?: string[]; score?: number;
}
export type StoredItem = Item & { id: number };

export function safeNorm(u: string): string {
  try { return normalizeUrl(u).url; } catch { return u; }
}

export function putItems(db: DB, runId: string, items: Item[]): number[] {
  const ins = db.prepare("INSERT INTO results (run_id, data, norm_url, created_at) VALUES (?,?,?,?)");
  return items.map((it) => Number(ins.run(runId, JSON.stringify(it), safeNorm(it.source_url), now()).lastInsertRowid));
}

export function queryItems(db: DB, runId: string, includeMerged = false): StoredItem[] {
  const rows = db.prepare(`SELECT id, data FROM results WHERE run_id=? ${includeMerged ? "" : "AND merged_into IS NULL"} ORDER BY id`).all(runId) as unknown as { id: number; data: string }[];
  return rows.map((r) => ({ ...JSON.parse(r.data), id: r.id }));
}

const tokens = (s: string) => new Set(s.toLowerCase().replace(/[^a-z0-9ऀ-ॿ]+/g, " ").split(" ").filter((t) => t.length > 1));
export function jaccard(a: string, b: string): number {
  const x = tokens(a), y = tokens(b);
  if (!x.size || !y.size) return 0;
  let i = 0;
  for (const t of x) if (y.has(t)) i++;
  return i / (x.size + y.size - i);
}
const priceOf = (it: Item): number | null => {
  const p = it.fields?.price ?? it.fields?.rent ?? it.fields?.amount;
  if (p === undefined || p === null) return null;
  const n = typeof p === "number" ? p : Number(String(p).replace(/[^\d.]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
};
const localityOf = (it: Item): string | null => {
  const l = it.fields?.locality ?? it.fields?.area ?? it.fields?.location ?? it.fields?.address;
  return typeof l === "string" && l.trim() ? l.trim().toLowerCase() : null;
};

export function isDuplicate(a: StoredItem, b: StoredItem): boolean {
  if (safeNorm(a.source_url) === safeNorm(b.source_url)) return true;
  if (jaccard(a.title, b.title) < 0.7) return false;
  const pa = priceOf(a), pb = priceOf(b);
  if (pa === null || pb === null || pa !== pb) return false;
  const la = localityOf(a), lb = localityOf(b);
  if (la && lb && la !== lb && !la.includes(lb) && !lb.includes(la)) return false;
  return true;
}

export function dedupeRun(db: DB, runId: string): { kept: number; merged: number } {
  const items = queryItems(db, runId);
  const survivors: StoredItem[] = [];
  let merged = 0;
  for (const it of items) {
    const tgt = survivors.find((s) => isDuplicate(s, it));
    if (!tgt) { survivors.push(it); continue; }
    merged++;
    const flags = [...new Set([...(tgt.flags ?? []), ...(it.flags ?? [])])];
    const better = (it.verified && !tgt.verified) || ((it.score ?? 0) > (tgt.score ?? 0) && !!it.verified === !!tgt.verified);
    const keep = better ? it : tgt, drop = better ? tgt : it;
    const next: StoredItem = { ...keep, flags: flags.length ? flags : undefined, fields: { ...drop.fields, ...keep.fields },
      evidence: keep.evidence === drop.evidence ? keep.evidence : `${keep.evidence} | also: ${drop.source_domain}` };
    const { id, ...data } = next;
    db.prepare("UPDATE results SET data=? WHERE id=?").run(JSON.stringify(data), keep.id);
    db.prepare("UPDATE results SET merged_into=? WHERE id=?").run(keep.id, drop.id);
    survivors[survivors.indexOf(tgt)] = next;
  }
  return { kept: survivors.length, merged };
}

export function diffResults(prev: Item[], cur: Item[]) {
  const key = (i: Item) => safeNorm(i.source_url);
  const pm = new Map(prev.map((i) => [key(i), i]));
  const cm = new Map(cur.map((i) => [key(i), i]));
  const added: Item[] = [], changed: { item: Item; before: Item; changes: Record<string, [any, any]> }[] = [], removed: Item[] = [];
  for (const [k, c] of cm) {
    const p = pm.get(k);
    if (!p) { added.push(c); continue; }
    const ch: Record<string, [any, any]> = {};
    if (priceOf(p) !== priceOf(c)) ch.price = [priceOf(p), priceOf(c)];
    if (p.title !== c.title) ch.title = [p.title, c.title];
    if (p.fields?.availability !== c.fields?.availability) ch.availability = [p.fields?.availability, c.fields?.availability];
    if (Object.keys(ch).length) changed.push({ item: c, before: p, changes: ch });
  }
  for (const [k, p] of pm) if (!cm.has(k)) removed.push(p);
  return { new: added, changed, removed };
}

export function monitorDiff(db: DB, name: string, runId: string) {
  const m = db.prepare("SELECT name FROM monitors WHERE name=?").get(name);
  if (!m) return null;
  const prevRow = db.prepare("SELECT run_id FROM monitor_runs WHERE name=? AND run_id<>? ORDER BY id DESC LIMIT 1").get(name, runId) as { run_id: string } | undefined;
  const exists = db.prepare("SELECT 1 FROM monitor_runs WHERE name=? AND run_id=?").get(name, runId);
  if (!exists) db.prepare("INSERT INTO monitor_runs (name, run_id, at) VALUES (?,?,?)").run(name, runId, now());
  const cur = queryItems(db, runId);
  const prev = prevRow ? queryItems(db, prevRow.run_id) : [];
  return { previous_run_id: prevRow?.run_id ?? null, ...diffResults(prev, cur) };
}

const csvCell = (v: any) => { const s = v === undefined || v === null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

export function exportRun(db: DB, runId: string, format: "md" | "csv" | "json"): string {
  if (!/^[A-Za-z0-9_-]+$/.test(runId)) throw new Error("invalid run_id");
  const items = queryItems(db, runId);
  const dir = join(dataDir(), "exports");
  mkdirSync(dir, { recursive: true });
  const path = join(dir, `${runId}.${format}`);
  let body: string;
  if (format === "json") body = JSON.stringify(items, null, 2);
  else if (format === "csv") {
    const fieldKeys = [...new Set(items.flatMap((i) => Object.keys(i.fields ?? {})))];
    const head = ["title", "entity_type", "source_url", "source_domain", "verified", "score", "flags", ...fieldKeys];
    body = [head.join(","), ...items.map((i) => [i.title, i.entity_type, i.source_url, i.source_domain, i.verified, i.score, (i.flags ?? []).join(";"), ...fieldKeys.map((k) => i.fields?.[k])].map(csvCell).join(","))].join("\n");
  } else {
    body = `# meso results (${runId})\n\n` + items.map((i, n) => `${n + 1}. [${i.title}](${i.source_url}) (${i.source_domain})${i.verified ? " verified" : ""}${i.flags?.length ? " flags: " + i.flags.join(", ") : ""}\n` +
      Object.entries(i.fields ?? {}).map(([k, v]) => `   - ${k}: ${typeof v === "object" ? JSON.stringify(v) : v}`).join("\n") + (i.evidence ? `\n   - evidence: ${i.evidence}` : "")).join("\n\n") + "\n";
  }
  writeFileSync(path, body);
  return path;
}
