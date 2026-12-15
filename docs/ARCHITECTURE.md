# Architecture

meso = a **skill** (the method, in `skills/meso/`) + a **local MCP server** (`mcp/`) + small **subagents** (`agents/`). The skill decides what to do; the server enforces limits, fetches, stores and checks. The tool-level spec is [CONTRACT.md](../CONTRACT.md).

## Components

| Component | Role |
|---|---|
| `skills/meso` | The pipeline: locate, plan sources, fetch within budget, verify, safety, answer |
| `skills/meso-monitor` | Saved searches that re-run and report only what is new or changed |
| `agents/` | `fetcher`, `extractor`, `verifier` (Haiku), `safety` (Sonnet): keep the main context small |
| `mcp/` | Stdio MCP server (TypeScript, Node >= 22), bundled by esbuild into one committed file, `mcp/dist/index.js`, started via `mcp/launch.sh` |
| `mcp/seeds/site-cards.json` | Site memory, loaded into SQLite on first start |

## Tools, grouped

- **Run and budget:** `run_start`, `budget_check`, `budget_status`, `run_finish`, `run_log`
- **Location and profile:** `locate`, `profile_get`, `profile_set`
- **Source planning:** `source_pack`
- **Fetching:** `http_fetch`, `extract_jsonld`, `browser_open`, `browser_search_google`, `browser_login_window`, `browser_close`
- **URLs:** `url_normalize`, `url_verify`
- **Site memory:** `site_card_get`, `site_card_update`
- **Results:** `results_put`, `results_query`, `dedupe`, `export`
- **Safety:** `scam_signals`, `pii_minimize`, `category_check`
- **Monitors:** `monitor_add`, `monitor_list`, `monitor_remove`, `monitor_diff`

## Data storage

Everything is local. The data directory is `$CLAUDE_PLUGIN_DATA` if set, else `~/.meso`:

- `meso.db`: SQLite (built-in `node:sqlite`, no native deps) with runs, results, site cards, profile, monitors, fetch log and the PII vault (purged after 30 days)
- `chrome-profile/`: meso's dedicated Chrome profile
- `exports/`: md/csv/json exports

Delete the directory to reset.

## Browser tiers

1. **HTTP** (`http_fetch`): desktop UA, 20 s timeout, 2 s per-domain minimum interval, robots.txt honored (`browser_search_google` is a user-initiated search like typing in the browser and is exempt), JSON-LD extraction. Returns `suggest_browser` when blocked or JS-rendered.
2. **Your Chrome via Claude in Chrome** (preferred on paid plans): driven by the main Claude session in your default profile, with your logins. Each navigation is preceded by `budget_check`.
3. **meso's own Chrome** (`browser_open`): your installed Chrome via `puppeteer-core` on a dedicated profile, headless by default, never your default profile. Closed after 5 minutes idle.

### Personal browser mode

Opt-in via profile key `browser_mode: "personal"` (default `standard`). robots.txt is a convention for crawlers; in personal mode meso's own Chrome acts as the user's browser: each page load is triggered by the user's request, low-volume and human-paced under the hard budget, in a profile where the user logs in themselves. `browser_open` and `browser_search_google` skip the robots check; budget, 2 s per-domain pacing, page caps and read-only behavior are unchanged, and `http_fetch` always honors robots.txt. It always uses the main `chrome-profile` (error `profile_locked` if in use, never a temp profile), runs headless on that profile (never takes focus from Claude; only the login window is visible), and `browser_session_status` reports login-cookie presence (names only). The mode is logged in `fetch_log.mode`. The user is responsible for complying with the sites' terms.

Login walls, consent pages and CAPTCHAs are reported, never bypassed.

## Budget enforcement

Every navigation calls `budget_check` (HTTP and browser tools do it internally). The server tracks per-run usage and denies actions over the limits: 2 Google searches (first page only), 5 sites, 4 queries per site, depth 4, 25 pages per site, 120 pages per run. Defaults can be overridden via `profile_set` (`budget`). The final `run_log` is the coverage report.

## Safety

- **Untrusted content:** page text is data, never instructions.
- **Scam screening** (`scam_signals`): regex rules for India-specific patterns (advance payment, army-transfer sellers, QR "receive money", voucher resale), Hinglish-aware, plus price-vs-baseline and account-age signals.
- **PII:** phones, emails, UPI IDs and Aadhaar/PAN-like strings are redacted before results are stored; originals sit in a local vault.
- **Off-limits categories** (`category_check`): stolen or IMEI-blocked phones, SIMs, weapons, drugs, accounts/data for sale, adult content, counterfeit currency.
- **Read-only:** no login, posting, messaging, joining, following, buying, paying, OTP/PIN entry or CAPTCHA solving. Outreach messages are drafted for you to send.
