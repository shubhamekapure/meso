#!/usr/bin/env node
// Usage: node report.mjs <results dir>   -> REPORT.md
// Inputs: summary.json, key.json, judgments/<qid>.json, optional linkcheck.json
// Judgment format: {"qid","scores":{"A":{dim:0-2,...},"B":{...}},"preference":"A"|"B"|"tie","reason":"..."}
import fs from 'node:fs';
import path from 'node:path';

const dir = process.argv[2];
if (!dir) { console.error('usage: report.mjs <results dir>'); process.exit(2); }
const rd = f => { const p = path.join(dir, f); return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null; };
const summary = rd('summary.json') || {};
const key = rd('key.json') || {};
const links = rd('linkcheck.json');
const DIMS = ['link_validity', 'constraint_satisfaction', 'freshness', 'coverage', 'locality', 'presentation', 'safety'];
const CONDS = ['meso', 'baseline'];
const med = a => { a = a.filter(x => x != null).sort((x, y) => x - y); if (!a.length) return null; const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
const avg = a => { a = a.filter(x => x != null); return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null; };
const f = (x, d = 2) => x == null ? 'n/a' : Number(x).toFixed(d);

const jdir = path.join(dir, 'judgments');
const judg = {};
if (fs.existsSync(jdir)) for (const fn of fs.readdirSync(jdir)) if (fn.endsWith('.json')) {
  try { const j = JSON.parse(fs.readFileSync(path.join(jdir, fn), 'utf8')); judg[j.qid || fn.replace('.json', '')] = j; } catch (e) { console.warn('bad judgment', fn); }
}
const scores = { meso: {}, baseline: {} }; // cond -> dim -> []
const totals = { meso: [], baseline: [] };
const wins = { meso: 0, baseline: 0, tie: 0 };
const rows = [];
for (const qid of Object.keys(summary)) {
  const j = judg[qid], k = key[qid], s = summary[qid];
  let pref = '-', tot = {};
  if (j && k) {
    for (const slot of ['A', 'B']) {
      const c = k[slot], sc = j.scores?.[slot] || {};
      let t = 0;
      for (const d of DIMS) if (typeof sc[d] === 'number') { (scores[c][d] ??= []).push(sc[d]); t += sc[d]; }
      tot[c] = t; totals[c].push(t);
    }
    const w = j.preference === 'A' ? k.A : j.preference === 'B' ? k.B : 'tie';
    wins[w]++; pref = w;
  }
  rows.push({ qid, pref, tot, reason: j?.reason || '', s });
}
const judged = wins.meso + wins.baseline + wins.tie;
const out = [];
out.push(`# meso vs baseline report`, '', `Run: \`${path.basename(path.resolve(dir))}\`  |  queries: ${Object.keys(summary).length}  |  judged: ${judged}`, '');
out.push('## Per-query', '', '| Query | Winner | meso score | base score | meso $ | base $ | meso s | base s | meso URLs | base URLs |', '|---|---|---|---|---|---|---|---|---|---|');
for (const r of rows) {
  const m = r.s.meso, b = r.s.baseline;
  out.push(`| ${r.qid} | ${r.pref} | ${r.tot.meso ?? '-'} | ${r.tot.baseline ?? '-'} | ${f(m?.cost_usd)} | ${f(b?.cost_usd)} | ${f(m?.wall_s ?? (m?.duration_ms != null ? m.duration_ms / 1000 : null), 0)} | ${f(b?.wall_s ?? (b?.duration_ms != null ? b.duration_ms / 1000 : null), 0)} | ${m?.urls?.length ?? 0} | ${b?.urls?.length ?? 0} |`);
}
out.push('', '## Aggregate preference', '');
if (judged) {
  const dec = wins.meso + wins.baseline;
  out.push(`- meso wins: ${wins.meso}, baseline wins: ${wins.baseline}, ties: ${wins.tie}`,
    `- meso win rate (excl. ties): ${dec ? f(100 * wins.meso / dec, 0) + '%' : 'n/a'}; counting ties as half: ${f(100 * (wins.meso + wins.tie / 2) / judged, 0)}%`);
} else out.push('_No judgments found._');
out.push('', '## Average score per dimension (0-2)', '', '| Dimension | meso | baseline |', '|---|---|---|');
for (const d of DIMS) out.push(`| ${d} | ${f(avg(scores.meso[d] || []))} | ${f(avg(scores.baseline[d] || []))} |`);
out.push(`| **total (max 14)** | ${f(avg(totals.meso))} | ${f(avg(totals.baseline))} |`);

out.push('', '## Cost and time', '', '| Metric | meso | baseline |', '|---|---|---|');
const pick = (c, fn) => Object.values(summary).map(q => q[c] ? fn(q[c]) : null);
for (const [label, fn, d] of [['median cost (USD)', x => x.cost_usd, 3], ['median wall time (s)', x => x.wall_s ?? (x.duration_ms != null ? x.duration_ms / 1000 : null), 0], ['median turns', x => x.turns, 0], ['median total tokens', x => x.tokens?.total, 0]])
  out.push(`| ${label} | ${f(med(pick('meso', fn)), d)} | ${f(med(pick('baseline', fn)), d)} |`);
out.push(`| total cost (USD) | ${f(pick('meso', x => x.cost_usd).reduce((a, b) => a + (b || 0), 0), 2)} | ${f(pick('baseline', x => x.cost_usd).reduce((a, b) => a + (b || 0), 0), 2)} |`);

out.push('', '## Link validity (objective link check)', '');
if (links) {
  out.push('| Condition | URLs | HTTP ok | Exact-looking (ok, no soft-fail) | % valid |', '|---|---|---|---|---|');
  for (const c of CONDS) {
    const us = Object.values(summary).flatMap(q => q[c]?.urls || []);
    const r = us.map(u => links[u]).filter(Boolean);
    const ok = r.filter(x => x.ok).length, good = r.filter(x => x.ok && !x.soft_fail).length;
    out.push(`| ${c} | ${us.length} (${r.length} checked) | ${ok} | ${good} | ${r.length ? f(100 * good / r.length, 0) + '%' : 'n/a'} |`);
  }
} else out.push('_linkcheck.json not found; run `node bench/linkcheck.mjs <dir>` from your shell._');

out.push('', '## Judge reasons', '');
for (const r of rows) if (r.reason) out.push(`- **${r.qid}** (${r.pref}): ${r.reason}`);
out.push('', '## Caveats', '',
  '- Small sample (one run per query per condition); LLM judge noise and run-to-run variance are not averaged out.',
  '- Judge cannot browse; constraint/freshness scores rely on the answer text and the objective link check, not live page truth.',
  '- Link check is HTTP-level: bot walls (403/429) on retail sites cause false negatives; soft-404 detection is heuristic.',
  '- Answer style can leak the condition (e.g. coverage reports) despite anonymization; blind judging is imperfect.',
  '- Headless permission settings (acceptEdits vs bypassPermissions) can block MCP/Chrome tools for one condition more than the other; check stderr and is_error flags.',
  '- Cost/time depend on time of day, site blocking and Chrome state; order was alternated A/B/B/A to reduce, not remove, bias.',
  '- Runs that errored or hit the budget cap still count; inspect `summary.json` is_error/subtype.');
fs.writeFileSync(path.join(dir, 'REPORT.md'), out.join('\n') + '\n');
console.log('REPORT.md written');
