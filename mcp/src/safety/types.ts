/** Minimal subset of node:sqlite DatabaseSync used by the safety module. */
export interface StatementLike {
  run(...params: any[]): unknown;
  all(...params: any[]): unknown[];
}
export interface DatabaseSyncLike {
  exec(sql: string): unknown;
  prepare(sql: string): StatementLike;
}

export interface ScamMeta {
  price?: number;
  baseline_price?: number;
  account_age_days?: number;
  platform?: string;
  category?: string;
}
export interface ScamFlag {
  code: string;
  label: string;
  evidence: string;
}
export interface ScamResult {
  score: number;
  level: "low" | "medium" | "high";
  flags: ScamFlag[];
}
export interface CategoryResult {
  allowed: boolean;
  category?: string;
  reason?: string;
}
