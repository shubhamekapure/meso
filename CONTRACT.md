# meso: interface contract (source of truth for all builders)

meso is a Claude plugin (Claude Code + Cowork, macOS) that answers any query needing **live, local web results**
(products with correct links, events near me, peer-to-peer listings, flatmates, services, local info…).
Background design: `docs/PLAN.md`. Plain-HTTP reachability findings: `docs/fetch-matrix.md`.
If this contract and PLAN.md disagree, **this contract wins**.

## 1. Repository layout and ownership

```
meso/
  .claude-plugin/plugin.json        (packaging agent)
  .claude-plugin/marketplace.json   (packaging agent; local marketplace for dev install)
  .mcp.json                         (packaging agent)
  skills/meso/SKILL.md              (skill agent)
  skills/meso/references/*.md       (skill agent)
  skills/meso-monitor/SKILL.md      (skill agent)
  agents/*.md                       (skill agent)
  mcp/                              (mcp-core agent, except mcp/src/safety/**)
  mcp/src/safety/**                 (safety agent)
  mcp/seeds/site-cards.json         (seeds agent)
  evals/                            (evals agent)
  docs/                             (orchestrator)
```
**Never** create a top-level `bin/` directory (Cowork refuses such plugins). Only edit files you own.

## 2. Runtime and storage
- MCP server: TypeScript, Node ≥ 22, stdio transport, `@modelcontextprotocol/sdk`, `zod` for schemas.
- Bundle with **esbuild into one file `mcp/dist/index.js`** with all deps inlined. The dist file is committed so users don't run `npm install`.
- Storage: **`node:sqlite`** (built-in, no native deps). DB path: `${MESO_DATA_DIR}/meso.db`, where `MESO_DATA_DIR` = env `CLAUDE_PLUGIN_DATA` if set, else `~/.meso`. Create it if missing.
- Server name: `meso`. In Claude, tools appear as `mcp__plugin_meso_meso__<tool>` (plugin install) or `mcp__meso__<tool>` (manual). Docs and skills should refer to tools by their **short names** below.
- All tools return JSON text content. Errors are `{ "ok": false, "error": "<code>", "message": "..." }`; success is `{ "ok": true, ... }`.

## 3. Budget policy (user decision, enforced by the server)

Per **run** (one user query):

| Limit | Value | Meaning |
|---|---|---|
| `google_searches` | 2 | Google SERP loads, **first page only** (no `start=`/page 2) |
| `sites` | 5 | distinct websites (registrable domain, e.g. `reddit.com`) opened in a run, any tier (HTTP or browser) |
| `queries_per_site` | 4 | searches/filter queries issued inside one site |
| `max_depth` | 4 | navigation depth within a site: 1 = site/listing/search page, 2 = item/post, 3 = comments/replies/sub-page, 4 = one further level. Depth > 4 is denied |
| `pages_per_site` | 25 | scalability cap on total page loads per site (all depths) |
| `pages_per_run` | 120 | scalability cap on total page loads per run (incl. SERPs) |

Limits are stored in the profile (`budget` key) and can be changed with `profile_set`, but the defaults above ship. Every navigation/fetch must be preceded by `budget_check`. `http_fetch` calls it internally.

## 4. MCP tools (exact names and params)

### Run and budget
- `run_start({ query: string, city?: string })` → `{ ok, run_id, limits, location }`. Creates a run. Resolves location (see `locate`).
- `budget_check({ run_id, kind: "google_search" | "site_query" | "page", url: string, depth?: 1|2|3|4 })` → `{ ok: true, allowed: true, remaining: {...} }` or `{ ok: true, allowed: false, reason, remaining }`. **Records usage when allowed** (call once per actual action). `google_search` also rejects URLs containing a `start=` param > 0. A new domain on `site_query`/`page` consumes a `sites` slot. `site_query` = an in-site search/filter results load: it consumes 1 query **and** 1 page (depth 1); callers do not also call `page` for it. `page` = any other load. `google_search` consumes 1 search and 1 run page, but no site slot.
- `budget_status({ run_id })` → current usage vs limits.
- `run_finish({ run_id, summary?: string })` → final usage plus a coverage report object (see run_log).

### Location and profile
- `locate({ refresh?: boolean })` → `{ ok, city, region, country, lat, lon, source: "profile"|"ip"|"cache", fetched_at }`. Order: explicit profile `home_city` if the user set one → cached IP lookup (< 24h) → IP lookup via `https://ipinfo.io/json`, falling back to `https://ipapi.co/json/`. Never sends anything except the plain GET.
- `profile_get()` / `profile_set({ key, value })`. Keys: `home_city`, `home_area`, `office_location`, `radius_km` (default 10), `budget` (object overriding §3), `currency` (default INR), `language` (default en-IN).

### Fetching (HTTP tier)
- `http_fetch({ run_id, url, depth })` → `{ ok, status, final_url, blocked: null|"captcha"|"forbidden"|"rate_limited"|"timeout"|"challenge"|"network", title, canonical, jsonld: object[], embedded_json_keys: string[], text (cleaned, ≤ 40k chars), links: {href,text}[] (≤ 200), fetched_at }`. Desktop Chrome UA, 20s timeout, per-domain min interval 2s, honors robots.txt Disallow, calls budget internally (`kind:"page"`), records the outcome into the site card's block history.
- `http_fetch` also returns `suggest_browser: boolean` (true when blocked, or the page looks JS-rendered: < 500 chars of text and >= 5 scripts; false for robots.txt refusals).
- `extract_jsonld({ html?: string, url?: string, run_id? })` → normalized `Product` / `Offer` / `Event` / `Place` / `ItemList` objects.

### URLs
- `url_normalize({ url })` → `{ ok, url, removed_params }`. Strips trackers (utm_*, fbclid, gclid, otracker, lid, tag, ref, ref_, srsltid, si, igsh) and keeps identity params (Flipkart `pid`, Shopify `variant`, YouTube `v`…). Amazon becomes `https://www.amazon.in/dp/<ASIN>`.
- `url_verify({ run_id, url, expect?: { title_contains?, price?, currency? } })` → `{ ok, status, final_url, matches: { title?, price? }, checked_at }` (counts against budget).

### Site memory
- `site_card_get({ domain? , category?, city? })` → matching cards.
- `site_card_update({ domain, patch })` → merges fields.
- Card shape: `{ domain, name, categories: string[], cities: string[] | ["*"], tier: "http"|"http-partial"|"browser"|"login", search_url_template?: string (with {q} {city} placeholders), filters?: object, data_locations?: string[], login_required: boolean, notes?: string, trust: "high"|"medium"|"low", block_history: {at,kind}[], success_count, fail_count, last_verified?: string }`.
- On first start the server loads `mcp/seeds/site-cards.json` (array of cards) into the DB if the table is empty. Path resolved relative to the bundle: `../seeds/site-cards.json`.

### Results
- `results_put({ run_id, items: Item[] })` → ids. `Item = { source_url, source_domain, title, entity_type, fields: object, evidence: string, fetched_at, verified?: boolean, flags?: string[], score?: number }`. Before storing, `fields` pass through `pii_minimize`.
- `results_query({ run_id })` → items.
- `dedupe({ run_id })` → merges duplicates (same normalized URL, or fuzzy title + price + locality) → `{ kept, merged }`.
- `export({ run_id, format: "md"|"csv"|"json" })` → `{ ok, path }` written under `${MESO_DATA_DIR}/exports/`.

### Safety (implemented in `mcp/src/safety/`, registered by mcp-core)
- `scam_signals({ text, meta?: { price?, baseline_price?, account_age_days?, platform?, category? } })` → `{ ok, score (0-100), level: "low"|"medium"|"high", flags: {code, label, evidence}[] }`.
- `pii_minimize({ record: object, reveal?: boolean })` → the record with phone numbers, emails, UPI IDs and Aadhaar/PAN-like strings replaced by `[redacted:phone#<hash6>]` etc. The originals are kept only in a local `pii_vault` table (purged after 30 days).
- `category_check({ text })` → `{ allowed: boolean, category?, reason? }` (off-limits: stolen/IMEI-blocked phones, SIMs, weapons, drugs, accounts/data for sale, adult, counterfeit currency).
- Safety module exports (TS): `scamSignals(input)`, `piiMinimize(record, opts)`, `categoryCheck(text)`, `purgePiiVault(db, days)`.

### Monitors
- `monitor_add({ name, query, spec?: object })`, `monitor_list()`, `monitor_remove({ name })`.
- `monitor_diff({ name, run_id })` → compares this run's results with the previous run for the monitor → `{ new, changed, removed }`.

### Coverage
- `run_log({ run_id })` → `{ sources: [{domain, tier_used, queries, pages, max_depth_reached, outcome, blocked?}], google_searches_used, totals, budget }`.

### Source planning
- `source_pack({ query, intent: "buy-catalog"|"compare"|"p2p-listing"|"rentals"|"flatmates"|"event"|"place-service"|"person-match"|"information"|"other", city?, country? })` → `{ ok, intent, city, country, shortcuts, mandatory: Source[], recommended: Source[], google_queries: string[], notes: string[] }`, `Source = { domain, why, login_likely, urls }` (ready-to-open, URL-encoded search URLs). Deterministic, no network. Shortcuts in the query (`reddit:`, `reddit://`, `r/<sub>`, `fb:`, `facebook:`, `fb://`, `olx:`, `amazon:`, `flipkart:`, `myntra:`, `x:`, `twitter:`, `x://`, `insta:`, `linkedin:`, `nobroker:`, `justdial:`, `site:<domain>`) force sources (first in `mandatory`, `why: "requested by user"`) and are stripped from the search text. Community intents (and "other" with local/social words) get Reddit + Facebook mandatory (+ X mandatory for event/flatmates/rentals/person-match, recommended otherwise); buy-catalog/compare get the top 2 retailers mandatory and no mandatory social; information has no mandatory social. Mandatory ≤ 3, mandatory + recommended ≤ 8, `google_queries` ≤ 2. `country` is ISO-3166 alpha-2 (server defaults it from the cached IP location, else a known Indian city implies IN, else IN); IN keeps the Indian retailer/community lists, other countries get local Amazon + eBay (+ category retailers), local rental/used/event/service sites, a sanitized-city subreddit guess (noted in `notes`) plus a cross-Reddit search, and country-named Google queries. Facebook Marketplace city slugs are unverified.

### Browser tier (meso-native)
Self-contained: meso drives the user's **installed Google Chrome** (`/Applications/Google Chrome.app`, or `MESO_CHROME_PATH`) through `puppeteer-core` (bundled; no browser download, no Claude in Chrome needed). It uses a **dedicated persistent profile** at `${MESO_DATA_DIR}/chrome-profile` and never touches the user's default Chrome profile. One shared instance, launched lazily, closed after 5 minutes idle (30 min after `browser_login_window`). Headless by default; `MESO_HEADFUL=1` or profile key `browser_headful=true` shows the window. Read-only: it never fills forms, clicks buy/post/message/follow, logs in, or solves CAPTCHAs; prefer search URLs over typing. In the default `standard` mode `browser_open` honors robots.txt (`browser_search_google` is exempt, see below); both modes use the shared per-domain 2s limiter. See *Personal browser mode* below.
- `browser_open({ run_id, url, depth?, wait_for?: "load"|"networkidle", scrolls?: 0-3, kind?: "page"|"site_query" })` -> same shape as `http_fetch` plus `tier: "browser"`. Budget kind is `kind` (default `page`; use `site_query` for in-site search result pages). 30s navigation timeout. `blocked` additionally may be `"login_wall"` (redirect to a login URL, or a password form with little content) or `"consent"`; a `login_wall` result includes `login_hint`. Outcomes go to `fetch_log` (tier `browser`) and the site card.
- `browser_search_google({ run_id, query })` -> `{ ok, status, final_url, blocked: null|"captcha"|"consent"|"timeout"|"network", serp_status: "ok"|"consent"|"captcha"|"no_results", results: [{ title, url, snippet, url_approx? }], tier: "browser", fetched_at, message? }`. Budget kind `google_search`; loads `https://www.google.com/search?q=...&hl=<profile language>` (plus `gl=<country>` when the run's country is known, else omitted), first page only. It is a **user-initiated search (like typing in the browser) and is exempt from robots.txt** in every mode (Google's robots.txt disallows /search); `budget_check` rejects google.*/search URLs requested as `page`/`site_query`, so the only way to search Google is this tool. Google's opaque `/goto?url=` links are resolved to the real target with a plain redirect lookup (no target page is loaded); if one cannot be resolved the result carries only the site origin and `url_approx: true`. Consent and CAPTCHA pages are reported, never solved.
- `browser_login_window({ url })` -> opens a VISIBLE window on the meso profile so the user can log in themselves (e.g. facebook.com); returns immediately; never types credentials. Later `browser_open` calls reuse that session.
- `browser_session_status({ domains?: string[] })` -> `{ ok, sessions: [{ domain, logged_in, evidence: string[] }], note }`. Default domains: reddit.com, facebook.com, x.com, instagram.com, linkedin.com, olx.in. Checks the meso profile's cookies for login cookies (reddit `reddit_session`/`token_v2`, facebook `c_user`, x `auth_token`, instagram `sessionid`, linkedin `li_at`, others: any session-like cookie). `evidence` holds cookie names only; values are never returned. `logged_in` means a login cookie exists, not that it is still valid. Uses the main profile; returns `profile_locked` if it is in use.
- `browser_close()` -> `{ ok, closed }`.

**Personal browser mode** (opt-in). Profile key `browser_mode`: `"standard"` (default) or `"personal"`; `profile_set` rejects other values and `profile_get` shows it. robots.txt is a convention for crawlers; in personal mode meso acts as the user's own browser: every page load is triggered by the user's request, low-volume and human-paced under the hard budget, in a profile where the user logs in themselves. In personal mode `browser_open` and `browser_search_google` skip the robots.txt check and return `mode: "personal"|"standard"` (also stored in `fetch_log.mode`). Unchanged in all modes: budget checks, per-domain 2s pacing, page caps, no CAPTCHA solving, no form submission, read-only. `http_fetch` always respects robots.txt. Personal mode always uses the main `chrome-profile` (so logins from `browser_login_window` persist); if it is locked the call fails with `profile_locked` ("close the other meso session or the visible login window") instead of using a temporary profile (standard mode keeps that fallback). It runs headless like standard mode (new headless Chrome on the same profile, so saved logins apply) and never brings a window to the front or pulls the user out of Claude; only `browser_login_window` (or `browser_headful=true`) shows a window. If the login window is still open (it has at least one non-blank page), background calls fail with `login_window_open` instead of opening tabs in it; call `browser_close` to finish logging in. If the user already closed every window, meso detects zero pages and relaunches headless. A locked main profile (`SingletonLock`) is never launched against: standard mode uses a temporary profile (deleted on close), personal mode returns `profile_locked`. Robots refusals and unavailable-browser outcomes (`chrome_not_found`, `profile_locked`, `login_window_open`) consume no budget. A login wall returns `blocked: "login_wall"` with `login_hint` "run browser_login_window for <site> once". The user is responsible for complying with each site's terms.
- `run_log` reports `tier_used: "browser"` for domains opened through this tier. Profile key `browser_headful` (boolean) is accepted by `profile_set`.

## 5. Browser tier (Claude in Chrome)
Browser actions are done by the main Claude session with the Claude in Chrome tools, in the **user's default Chrome profile**. Before each navigation the session calls `budget_check` with the URL and depth. **Never** solve CAPTCHAs, log in, post, message, join, follow, purchase, or enter OTP/PIN/payment details. On a login wall or CAPTCHA: stop that site, record it with `site_card_update`, and tell the user.

## 6. Conventions
- TypeScript strict, ESM, `vitest` for tests. No network calls in unit tests (use fixtures in `mcp/test/fixtures/`).
- Keep the code host-agnostic (no Claude-specific APIs inside mcp/ beyond reading env vars).
