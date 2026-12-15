#!/usr/bin/env node
// Usage: node anonymize.mjs <results dir> [--seed N]
// Writes pairs/<qid>.json ({qid,query,A,B}) for judges and key.json (A/B -> condition) kept OUT of pairs/.
import fs from 'node:fs';
import path from 'node:path';

const dir = process.argv[2];
if (!dir) { console.error('usage: anonymize.mjs <results dir> [--seed N]'); process.exit(2); }
const si = process.argv.indexOf('--seed');
let seed = si > 0 ? Number(process.argv[si + 1]) : Date.now() % 2147483647;
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647; // minstd
const summary = JSON.parse(fs.readFileSync(path.join(dir, 'summary.json'), 'utf8'));
const queries = {};
const qf = new URL('./queries.txt', import.meta.url);
for (const l of fs.readFileSync(qf, 'utf8').split('\n')) {
  const i = l.indexOf('|'); if (i > 0 && !l.startsWith('#')) queries[l.slice(0, i)] = l.slice(i + 1);
}
const scrub = t => String(t).replace(/meso/gi, '[tool]');
fs.mkdirSync(path.join(dir, 'pairs'), { recursive: true });
const key = {};
for (const [qid, r] of Object.entries(summary)) {
  if (!r.meso || !r.baseline) { console.warn(`skip ${qid}: need both conditions`); continue; }
  const flip = rnd() < 0.5;
  const [a, b] = flip ? ['baseline', 'meso'] : ['meso', 'baseline'];
  key[qid] = { A: a, B: b };
  fs.writeFileSync(path.join(dir, 'pairs', `${qid}.json`), JSON.stringify({
    qid, query: queries[qid] ?? null,
    A: scrub(r[a].answer), B: scrub(r[b].answer),
  }, null, 2));
}
fs.writeFileSync(path.join(dir, 'key.json'), JSON.stringify(key, null, 2));
console.log(`pairs written: ${Object.keys(key).length}; key at key.json (do NOT show to judges)`);
