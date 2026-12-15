// Focus check: drives the built meso MCP server (personal browser mode, throwaway data dir) to open
// real pages, while polling the macOS frontmost app. Pass = no Chrome window ever becomes frontmost.
// Usage: node bench/focuscheck.mjs
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const data = mkdtempSync(join(tmpdir(), "meso-focus-"));
const front = () => { try { return execFileSync("osascript", ["-e", 'tell application "System Events" to get name of first application process whose frontmost is true'], { encoding: "utf8" }).trim(); } catch (e) { return "?"; } };

const srv = spawn(process.execPath, [join(root, "mcp/dist/index.js")], { env: { ...process.env, CLAUDE_PLUGIN_DATA: data }, stdio: ["pipe", "pipe", "inherit"] });
let buf = "", id = 0; const waiting = new Map();
srv.stdout.on("data", (d) => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); try { const m = JSON.parse(line); if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } } catch {} } });
const rpc = (method, params) => new Promise((res) => { const n = ++id; waiting.set(n, res); srv.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: n, method, params }) + "\n"); });
const call = async (name, args) => { const r = await rpc("tools/call", { name, arguments: args }); try { return JSON.parse(r.result.content[0].text); } catch { return r; } };

const seen = new Set(); let stop = false;
const poll = (async () => { while (!stop) { seen.add(front()); await new Promise((r) => setTimeout(r, 250)); } })();

await rpc("initialize", { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "focuscheck", version: "1" } });
srv.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
const before = front();
console.log("frontmost before:", before);
console.log("profile_set:", JSON.stringify(await call("profile_set", { key: "browser_mode", value: "personal" })).slice(0, 120));
const run = await call("run_start", { query: "focus check", city: "Test" });
for (const url of ["https://www.reddit.com/r/gurgaon/", "https://example.com/"]) {
  const r = await call("browser_open", { run_id: run.run_id, url });
  console.log("browser_open", url, "->", r.status ?? r.error, r.mode ?? "", (r.title || r.message || "").slice(0, 60));
}
console.log("session_status:", JSON.stringify(await call("browser_session_status", {})).slice(0, 160));
stop = true; await poll;
await call("browser_close", {}).catch(() => {});
srv.kill(); rmSync(data, { recursive: true, force: true });
const chromeFront = [...seen].filter((a) => /chrome/i.test(a));
console.log("frontmost apps seen:", [...seen].join(", "));
console.log(chromeFront.length ? "FAIL: Chrome came to the front" : "PASS: Chrome never came to the front");
process.exit(0);
