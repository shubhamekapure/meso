#!/usr/bin/env node
// Usage: node linkcheck.mjs <results dir> [--dry-run]   (needs network; run from your own shell)
// Reads summary.json, checks every URL (HEAD then GET fallback, desktop UA, 2s pacing per domain),
// writes linkcheck.json: { url: { status, final_url, title, ok, soft_fail, error } }
import fs from 'node:fs';
import path from 'node:path';

const dir = process.argv[2];
const dry = process.argv.includes('--dry-run');
if (!dir) { console.error('usage: linkcheck.mjs <results dir> [--dry-run]'); process.exit(2); }
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const summary = JSON.parse(fs.readFileSync(path.join(dir, 'summary.json'), 'utf8'));
const urls = [...new Set(Object.values(summary).flatMap(q => Object.values(q).flatMap(c => c.urls || [])))];
const byDomain = {};
for (const u of urls) { let h; try { h = new URL(u).hostname.replace(/^www\./, ''); } catch { h = '_bad'; } (byDomain[h] ??= []).push(u); }
console.log(`${urls.length} unique URLs across ${Object.keys(byDomain).length} domains (~${Math.max(0, ...Object.values(byDomain).map(a => a.length)) * 2}s minimum)`);
if (dry) { for (const u of urls) console.log(u); process.exit(0); }

const sleep = ms => new Promise(r => setTimeout(r, ms));
const SOFT = /(page not found|404|not found|no longer available|currently unavailable|access denied|captcha|robot check|sign in|log in)/i;

async function check(u) {
  const o = { status: null, final_url: null, title: null, ok: false, soft_fail: false, error: null };
  try {
    const opts = { redirect: 'follow', headers: { 'user-agent': UA, accept: 'text/html,*/*' }, signal: AbortSignal.timeout(20000) };
    let res = await fetch(u, { ...opts, method: 'HEAD' }).catch(() => null);
    let isGet = false;
    const html = r => (r?.headers.get('content-type') || '').includes('html');
    if (!res || res.status >= 400 || html(res)) { await sleep(2000); res = await fetch(u, { ...opts, method: 'GET' }); isGet = true; }
    o.status = res.status; o.final_url = res.url;
    if (isGet && html(res)) {
      const t = (await res.text()).slice(0, 300000);
      o.title = (t.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').replace(/\s+/g, ' ').trim().slice(0, 200) || null;
    }
    o.ok = res.status >= 200 && res.status < 400;
    o.soft_fail = o.ok && !!(o.title && SOFT.test(o.title));
    try { const p = new URL(o.final_url).pathname; if (p === '/' && new URL(u).pathname !== '/') o.soft_fail = true; } catch {}
  } catch (e) { o.error = String(e?.cause?.code || e?.message || e); }
  return o;
}
const out = {};
await Promise.all(Object.values(byDomain).map(async list => {
  for (let i = 0; i < list.length; i++) {
    if (i) await sleep(2000);
    out[list[i]] = await check(list[i]);
    console.log(`${out[list[i]].status ?? 'ERR'} ${list[i]}`);
  }
}));
fs.writeFileSync(path.join(dir, 'linkcheck.json'), JSON.stringify(out, null, 2));
console.log('linkcheck.json written');
