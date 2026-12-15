import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

// node:sqlite prints an ExperimentalWarning; suppress just that one (stderr only anyway).
const origEmit = process.emitWarning.bind(process);
(process as any).emitWarning = (w: any, ...rest: any[]) => {
  const msg = typeof w === "string" ? w : w?.message ?? "";
  const type = typeof rest[0] === "string" ? rest[0] : rest[0]?.type ?? w?.name;
  if (type === "ExperimentalWarning" && /SQLite/i.test(msg)) return;
  return (origEmit as any)(w, ...rest);
};
const require_ = createRequire(import.meta.url);
const { DatabaseSync } = require_("node:sqlite") as typeof import("node:sqlite");
export type DB = InstanceType<typeof DatabaseSync>;

export function dataDir(): string {
  return process.env.CLAUDE_PLUGIN_DATA || join(homedir(), ".meso");
}

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS profile (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY, query TEXT, city TEXT, location TEXT, limits TEXT,
  started_at TEXT, finished_at TEXT, summary TEXT);
CREATE TABLE IF NOT EXISTS budget_usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT NOT NULL, kind TEXT NOT NULL,
  domain TEXT, url TEXT, depth INTEGER, at TEXT);
CREATE INDEX IF NOT EXISTS idx_bu_run ON budget_usage(run_id);
CREATE TABLE IF NOT EXISTS site_cards (domain TEXT PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS results (
  id INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT NOT NULL, data TEXT NOT NULL,
  norm_url TEXT, merged_into INTEGER, created_at TEXT);
CREATE INDEX IF NOT EXISTS idx_res_run ON results(run_id);
CREATE TABLE IF NOT EXISTS pii_vault (
  hash6 TEXT, kind TEXT, value TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS monitors (name TEXT PRIMARY KEY, query TEXT, spec TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS monitor_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, run_id TEXT, at TEXT);
CREATE TABLE IF NOT EXISTS location_cache (key TEXT PRIMARY KEY, data TEXT, fetched_at TEXT);
CREATE TABLE IF NOT EXISTS fetch_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT, domain TEXT, url TEXT, depth INTEGER,
  status INTEGER, blocked TEXT, at TEXT, tier TEXT, mode TEXT);
`;

export function openDb(path?: string): DB {
  let p = path;
  if (!p) {
    const dir = dataDir();
    mkdirSync(dir, { recursive: true });
    p = join(dir, "meso.db");
  }
  const db = new DatabaseSync(p);
  db.exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;");
  db.exec(SCHEMA);
  try { db.exec("ALTER TABLE fetch_log ADD COLUMN tier TEXT"); } catch { /* already present */ }
  try { db.exec("ALTER TABLE fetch_log ADD COLUMN mode TEXT"); } catch { /* already present */ }
  return db;
}

export const now = () => new Date().toISOString();
