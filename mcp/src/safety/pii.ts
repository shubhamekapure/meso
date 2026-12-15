import { createHash } from "node:crypto";
import type { DatabaseSyncLike } from "./types.js";

type Kind = "pan" | "email" | "upi" | "aadhaar" | "phone";

interface Det {
  kind: Kind;
  re: RegExp;
  normalize: (m: string) => string;
}

const dets: Det[] = [
  { kind: "pan", re: /(?<![A-Za-z0-9])[A-Z]{5}\d{4}[A-Z](?![A-Za-z0-9])/g, normalize: (m) => m.toUpperCase() },
  {
    kind: "email",
    re: /(?<![\w.+-])[A-Za-z0-9][A-Za-z0-9._%+-]*@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}(?![\w@-])/g,
    normalize: (m) => m.toLowerCase(),
  },
  {
    // handle@psp: no dot after the handle (otherwise it is an email)
    kind: "upi",
    re: /(?<![\w.+-])[A-Za-z0-9][A-Za-z0-9._-]{1,63}@[A-Za-z][A-Za-z0-9]{1,24}(?![\w@-]|\.[A-Za-z0-9])/g,
    normalize: (m) => m.toLowerCase(),
  },
  {
    // 12 digits: 4-4-4 spaced/dashed, or contiguous (not a 91-prefixed mobile)
    kind: "aadhaar",
    re: /(?<![\d₹.,\w-])(?:[2-9]\d{3}[ -]\d{4}[ -]\d{4}|(?!91[6-9])[2-9]\d{11})(?![\d]|[ -]\d)/g,
    normalize: (m) => m.replace(/\D/g, ""),
  },
  {
    kind: "phone",
    re: /(?<![\d₹.,\w])(?:(?:\+|00)?91[ -]?)?0?[6-9]\d(?:[ -]?\d){8}(?!\d|[ -]\d)/g,
    normalize: (m) => m.replace(/\D/g, "").slice(-10),
  },
];

const hash6 = (v: string) => createHash("sha256").update(v).digest("hex").slice(0, 6);

function ensureVault(db: DatabaseSyncLike): void {
  db.exec("CREATE TABLE IF NOT EXISTS pii_vault (hash6 TEXT, kind TEXT, value TEXT, created_at TEXT)");
}

function store(db: DatabaseSyncLike, h: string, kind: string, value: string): void {
  const exists = db.prepare("SELECT 1 AS x FROM pii_vault WHERE hash6 = ? AND kind = ? AND value = ?").all(h, kind, value);
  if (exists.length === 0) {
    db.prepare("INSERT INTO pii_vault (hash6, kind, value, created_at) VALUES (?, ?, ?, ?)").run(
      h,
      kind,
      value,
      new Date().toISOString(),
    );
  }
}

/** Redact PII in a single string. */
function redactString(s: string, db?: DatabaseSyncLike): string {
  // Replace with placeholders in a single pass per detector; placeholders contain no PII-like text.
  let out = s;
  for (const d of dets) {
    out = out.replace(d.re, (m) => {
      const norm = d.normalize(m);
      const h = hash6(norm);
      if (db) store(db, h, d.kind, m.trim());
      return `[redacted:${d.kind}#${h}]`;
    });
  }
  return out;
}

function walk(v: unknown, db: DatabaseSyncLike | undefined, seen: WeakMap<object, unknown>): unknown {
  if (typeof v === "string") return redactString(v, db);
  if (v === null || typeof v !== "object") return v;
  if (seen.has(v)) return seen.get(v);
  if (Array.isArray(v)) {
    const arr: unknown[] = [];
    seen.set(v, arr);
    for (const x of v) arr.push(walk(x, db, seen));
    return arr;
  }
  if (v instanceof Date) return v;
  const o: Record<string, unknown> = {};
  seen.set(v, o);
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) o[k] = walk(x, db, seen);
  return o;
}

export function piiMinimize(
  record: unknown,
  opts: { reveal?: boolean; db?: DatabaseSyncLike; ttlDays?: number } = {},
): unknown {
  if (opts.reveal) return record;
  if (opts.db) {
    ensureVault(opts.db);
    if (opts.ttlDays != null) purgePiiVault(opts.db, opts.ttlDays);
  }
  return walk(record, opts.db, new WeakMap());
}

/** Delete vault rows older than `days`; returns number of rows removed. */
export function purgePiiVault(db: DatabaseSyncLike, days = 30): number {
  ensureVault(db);
  const cutoff = new Date(Date.now() - days * 86_400_000).toISOString();
  const rows = db.prepare("SELECT COUNT(*) AS n FROM pii_vault WHERE created_at < ?").all(cutoff) as { n: number | bigint }[];
  const n = Number(rows[0]?.n ?? 0);
  if (n > 0) db.prepare("DELETE FROM pii_vault WHERE created_at < ?").run(cutoff);
  return n;
}
