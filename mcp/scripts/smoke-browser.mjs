#!/usr/bin/env node
// Live smoke test for the browser tier. Usage: node mcp/scripts/smoke-browser.mjs [query] [--url=https://example.com]
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { fileURLToPath } from "node:url";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";

const args = process.argv.slice(2);
const urlArg = args.find((a) => a.startsWith("--url="))?.slice(6);
const query = args.find((a) => !a.startsWith("--")) ?? "cartoon hoodie india";
const dist = join(dirname(fileURLToPath(import.meta.url)), "../dist/index.js");
const data = mkdtempSync(join(tmpdir(), "meso-smoke-"));

const client = new Client({ name: "smoke", version: "0" });
await client.connect(new StdioClientTransport({ command: "node", args: [dist], env: { ...process.env, CLAUDE_PLUGIN_DATA: data, MESO_HOME_CITY: "Bengaluru" } }));
const call = async (name, a) => JSON.parse((await client.callTool({ name, arguments: a })).content[0].text);
const short = (o) => ({ ok: o.ok, error: o.error, message: o.message, tier: o.tier, status: o.status, blocked: o.blocked, final_url: o.final_url, title: o.title,
  text_chars: o.text?.length, links: o.links?.length, jsonld: o.jsonld?.length, suggest_browser: o.suggest_browser });
try {
  const run = await call("run_start", { query, city: "Bengaluru" });
  console.log("run", run.run_id);
  let target = urlArg;
  if (!target) {
    const s = await call("browser_search_google", { run_id: run.run_id, query });
    console.log("google:", { ok: s.ok, blocked: s.blocked, serp_status: s.serp_status, n: s.results?.length, message: s.message });
    for (const r of (s.results ?? []).slice(0, 5)) console.log("  -", r.title.slice(0, 70), "|", r.url);
    target = s.results?.[0]?.url;
  }
  if (target) {
    const o = await call("browser_open", { run_id: run.run_id, url: target, depth: 1, scrolls: 1 });
    console.log("open:", short(o));
  } else console.log("no URL to open");
  console.log("log:", JSON.stringify((await call("run_log", { run_id: run.run_id })).sources));
} finally {
  await call("browser_close", {}).catch(() => {});
  await client.close().catch(() => {});
}
