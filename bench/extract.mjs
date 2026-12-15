#!/usr/bin/env node
// Usage: node extract.mjs <results/ts dir>  -> writes summary.json
import fs from 'node:fs';
import path from 'node:path';

export const URL_RE = /https?:\/\/[^\s<>"'`\])}]+/g;
export function extractUrls(text) {
  const out = new Set();
  for (let u of String(text || '').match(URL_RE) || []) {
    u = u.replace(/[.,;:!?*_]+$/, '');
    out.add(u);
  }
  return [...out];
}

// Tolerant parse: object, array of stream events, or JSONL.
export function parseResult(raw) {
  let j;
  try { j = JSON.parse(raw); } catch {
    j = raw.split('\n').map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
    if (!j.length) return null;
  }
  if (Array.isArray(j)) {
    const r = [...j].reverse().find(x => x && x.type === 'result');
    if (r) return r;
    const a = [...j].reverse().find(x => x && x.type === 'assistant');
    const txt = a?.message?.content?.filter?.(c => c.type === 'text').map(c => c.text).join('\n');
    return txt ? { result: txt } : null;
  }
  return j;
}

const num = v => (typeof v === 'number' && isFinite(v) ? v : null);

export function summarize(obj, timing) {
  const u = obj?.usage || {};
  const inT = num(u.input_tokens), outT = num(u.output_tokens);
  const cr = num(u.cache_read_input_tokens), cc = num(u.cache_creation_input_tokens);
  let answer = obj?.result;
  if (typeof answer !== 'string') answer = answer == null ? '' : JSON.stringify(answer);
  return {
    answer,
    urls: extractUrls(answer),
    is_error: !!obj?.is_error || obj == null,
    subtype: obj?.subtype ?? null,
    cost_usd: num(obj?.total_cost_usd ?? obj?.cost_usd),
    duration_ms: num(obj?.duration_ms),
    wall_s: timing?.wall_s ?? null,
    exit_code: timing?.exit ?? null,
    turns: num(obj?.num_turns),
    tokens: { input: inT, output: outT, cache_read: cr, cache_creation: cc,
      total: [inT, outT, cr, cc].some(x => x != null) ? (inT||0)+(outT||0)+(cr||0)+(cc||0) : null },
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dir = process.argv[2];
  if (!dir) { console.error('usage: extract.mjs <results dir>'); process.exit(2); }
  const timings = {};
  const tf = path.join(dir, 'timings.jsonl');
  if (fs.existsSync(tf)) for (const l of fs.readFileSync(tf, 'utf8').split('\n').filter(Boolean)) {
    try { const t = JSON.parse(l); timings[`${t.qid}-${t.cond}`] = t; } catch {}
  }
  const summary = {};
  for (const f of fs.readdirSync(dir).sort()) {
    const m = f.match(/^(.+)-(meso|baseline)\.json$/);
    if (!m) continue;
    const [, qid, cond] = m;
    const obj = parseResult(fs.readFileSync(path.join(dir, f), 'utf8'));
    (summary[qid] ??= {})[cond] = summarize(obj, timings[`${qid}-${cond}`]);
  }
  fs.writeFileSync(path.join(dir, 'summary.json'), JSON.stringify(summary, null, 2));
  const n = Object.values(summary).reduce((a, q) => a + Object.keys(q).length, 0);
  console.log(`summary.json written: ${Object.keys(summary).length} queries, ${n} runs`);
}
