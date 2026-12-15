# meso MCP server

Stdio MCP server (Node >= 22, `node:sqlite`) implementing CONTRACT.md section 4. Data dir: `$CLAUDE_PLUGIN_DATA` or `~/.meso` (`meso.db`, `exports/`).

Tools: run_start, budget_check, budget_status, run_log, run_finish, locate, profile_get, profile_set, http_fetch, extract_jsonld, url_normalize, url_verify, site_card_get, site_card_update, results_put, results_query, dedupe, export, scam_signals, pii_minimize, category_check, monitor_add, monitor_list, monitor_remove, monitor_diff, browser_open, browser_search_google, browser_login_window, browser_close.

Browser tier: puppeteer-core (bundled into dist/index.js) driving the installed Google Chrome on a dedicated profile at `<data dir>/chrome-profile`. Env: `MESO_HEADFUL=1` (show window), `MESO_CHROME_PATH` (custom Chrome). Live check: `node mcp/scripts/smoke-browser.mjs`.

Budget: `site_query` = 1 query + 1 page (depth 1); `page` = 1 page at depth 1-4; `google_search` = 1 search + 1 page, first page only, no site slot.

```
npm install
npm run build      # bundles to dist/index.js (committed)
npm test           # vitest, no network
npm run typecheck
```
Set `CLAUDE_PLUGIN_DATA` to a temp dir for smoke runs.
