# Scout: a local web agent for Claude (implementation plan)

> Working name: **scout** (rename freely; plugin names must be kebab-case and must not start with `claude-` or `anthropic-`).
> Date: 2026-12-15. Target: user's own Mac, Claude Desktop (Cowork) and Claude Code, India-first (en_IN, IST).

---

## 1. What it is

A Claude plugin that answers **any query whose answer lives on the live, local web**: on retail sites, event pages, marketplaces, social posts, community groups, or paywalled sources. It does this by:

1. Working out what the user actually wants (entity type, hard/soft constraints, location, time).
2. Discovering the right sources **for this query** (not a fixed list).
3. Fetching cheaply where possible (HTTP / JSON / RSS) and falling back to the **user's own logged-in Chrome** (Claude in Chrome) where needed.
4. Extracting results into a schema generated for the query, **verifying** each one (live link, price/stock/date, location), screening for scams.
5. Returning a ranked, cited answer with a coverage report, and optionally saving it as a **monitor** that re-runs on a schedule.

The four example use cases are **test cases, not the product boundary**:

| Example | Intent family |
|---|---|
| Cartoon-print winter hoodie, correct buy link | Buy from catalog |
| House parties / networking events near me | Find event / happening |
| Vouchers, goods, used goods from people nearby | Peer-to-peer listing |
| Flatmate matching my criteria from FB/Reddit/X | Find person / match |

Other queries the same engine must handle: "pediatrician open Sunday near Koramangala with good reviews", "Hindi tutor for my kid under ₹600/hr", "coworking day pass near HSR", "used Royal Enfield Classic 350 under ₹1.2L in Pune", "which Indian banks give best FD rate this week", "find the ScienceDirect paper on X and summarize methods", "Diwali flight deals BLR→DEL".

**Design principles**
- **Local-first**: runs on the user's machine, the user's logins never leave it, and the user's Claude plan pays for model usage.
- **Read-only by default**: the agent finds, verifies, ranks and *drafts*. The user sends messages, pays and joins groups.
- **Generic engine + learned site memory**: no per-use-case code paths. Site knowledge is data that grows with use.
- **Auditable exhaustiveness**: "exhaustive" means a visible coverage report (what was checked, what failed, why), not an unbounded crawl.

---

## 2. Validated platform facts (official docs, checked 2026-12-15)

- **One plugin folder works in both Claude Code and Cowork** (Claude Desktop → Customize → Plugins → Add marketplace / Upload .zip). Cowork loads skills, commands, agents, hooks; **local stdio MCP servers load only when the Cowork session runs on this computer**. Plain chat ignores local MCP.
- **Avoid a top-level `bin/` dir** (claude.ai/Cowork refuse to install the plugin). **Avoid `${user_config.*}` without defaults** (Cowork doesn't prompt). Store settings in our own SQLite.
- **State** goes in `${CLAUDE_PLUGIN_DATA}` (persists across updates). Code goes in `${CLAUDE_PLUGIN_ROOT}` (replaced on update).
- `.mcpb` desktop extensions are deprecated as a directory route. A plugin may still reference one in `mcpServers`.
- **Claude in Chrome**: paid plans; Claude Code uses `claude --chrome` / `/chrome`; Cowork can use the Chrome connector. It **pauses for login pages and CAPTCHAs** (CAPTCHA bypass is prohibited), purchases and sensitive-data entry are restricted, per-site permission prompts apply, and prompt-injection classifiers run.
- **Subagents** inherit MCP tools (filterable). Whether Chrome tools work in subagents, and especially in background subagents that can't answer permission prompts, is **unconfirmed** (spike S2).
- **Scheduling**: Desktop scheduled tasks run locally with MCP access while the app is open and the machine is awake (one catch-up run after sleep). Cloud tasks can't reach local MCP. **Monitors are local-only.**
- **Location**: there is no API a plugin can read. Ask once, store in the profile, allow per-query override.

## 3. Desktop validation (audited 2026-12-15, read-only)

| Component | Status |
|---|---|
| Claude.app 19.9903.1 (Cowork present) | OK |
| Claude Code 2.1.347 | OK |
| Chrome 159 + native messaging host → Claude.app | OK |
| Claude in Chrome | Default "Shubham" v1.0.112, Work v1.0.91 (update), Data not installed |
| Node 22.19 / npm 10.9 / Python 3.14 / uv 0.6.9 (old) / git 2.39 | OK |
| Plugins / MCP servers / desktop config | none yet (clean slate) |

Live fetch test (17 sites, plain curl, see `fetch-matrix.md`): only **District and AllEvents** returned usable data over plain HTTP (Event JSON-LD). Myntra and Google gave partial HTML. Amazon, Bewakoof and **Reddit JSON/RSS were blocked** (403/429). Nine sites gave no response (unverified). Result: the **browser tier is the default** for retail, Reddit, marketplaces and rentals, and HTTP is the fast path mainly for event aggregators and sites the site memory proves open.

---

## 4. Architecture

```
scout/                                  (plugin root)
  .claude-plugin/plugin.json            manifest (name, version, mcpServers ref)
  .mcp.json                             registers scout-mcp (node ${CLAUDE_PLUGIN_ROOT}/mcp/dist/index.js)
  skills/scout/SKILL.md                 the method (pipeline, budgets, rules)
  skills/scout/references/
      intents.md                        intent families + example schemas
      retrieval-ladder.md               API → HTTP → browser → ask-user
      verification.md                   per-entity verification rules
      safety.md                         scam signals, never-do list, privacy
      search-craft.md                   query operators per engine/site (Google, X, Reddit, FB)
  skills/scout-monitor/SKILL.md         create / refresh / diff monitors
  commands/  (or skills)                /scout, /scout-deep, /scout-monitor, /scout-profile
  agents/
      source-scout.md     (haiku)       discover candidate sources for a query + city
      fetcher.md          (haiku)       run HTTP-tier fetch/extract over a source list
      extractor.md        (haiku)       messy page/post text → schema rows
      verifier.md         (haiku)       link/price/stock/date/location re-checks
      safety-screen.md    (sonnet)      scam/privacy judgment on shortlisted results
  mcp/                                  scout-mcp, TypeScript, stdio
  seeds/site-cards.json                 initial site memory (loaded into SQLite on first run)
```

**Who does what at runtime**
- **Main session (the user's chosen model)** plans, owns all **browser (Chrome) steps** (it can surface permission/login/CAPTCHA prompts to the user), synthesizes and ranks.
- **Haiku subagents** do high-volume, cheap work in parallel: HTTP fetch + extraction + verification.
- **Sonnet subagent** handles judgment-heavy screening (scams, ambiguous matches).
- If spike S2 shows Chrome works in foreground subagents, browser work can fan out too. Otherwise it stays serialized in the main session.

### 4.1 scout-mcp tools (local, Node/TS, SQLite via better-sqlite3)

| Tool | Purpose |
|---|---|
| `profile_get / profile_set` | home city/area, default radius, budget style, language, Chrome profile hint, office address for commute |
| `http_fetch(url, opts)` | polite GET: per-domain rate limit, desktop UA, timeout, robots.txt respect, retries. Returns status, final URL, **cleaned text, JSON-LD blocks, `__NEXT_DATA__`/embedded JSON, canonical URL, OpenGraph, links**, and a `blocked` classification (captcha/403/challenge/timeout) |
| `feed_fetch(url)` | RSS/Atom/iCal/Reddit `.json` → normalized items |
| `search_web(query, locale)` | pluggable provider: Brave/Tavily/SerpAPI if the user adds a key, else returns "use browser Google" instructions with a ready `gl=in&hl=en-IN` URL |
| `url_normalize / url_verify` | strip trackers (utm_*, fbclid, gclid, otracker, lid, tag, ref) while keeping identity params (ASIN path, Flipkart `pid`, Shopify `variant`); resolve redirects; check 200; compare title/price to expected |
| `site_card_get / site_card_update` | **site memory**: per domain the category, cities, best access tier, URL patterns/filters, data locations (JSON-LD/NEXT_DATA/selectors), login needed, block history, success rate, last-verified date |
| `results_put / results_query` | evidence store: every candidate with source, fetched_at, fields, verification status, flags |
| `dedupe(results)` | cross-source dedupe (same product/event/listing via canonical URL, title+price+locality fuzzy match, image hash where available) |
| `scam_signals(text, meta)` | rule-based red-flag scoring (advance payment, "army officer", "scan QR to receive", too-cheap vs baseline, off-platform push, new account) |
| `pii_minimize(record)` | redact phone/email by default; keep a local-only reveal handle |
| `monitor_add / list / run_diff` | saved query spec + last result set → returns new/changed/removed |
| `export(run_id, fmt)` | markdown / CSV / JSON |
| `run_log` | coverage report data: sources tried, tier used, outcome, counts |

---

## 5. The pipeline (the SKILL.md method)

**Step 0: Profile.** Make sure the location is known. Ask once and store it. A query can override it ("in Pune").

**Step 1: Understand.** Produce a *query spec*:
- intent family (buy-catalog · p2p-listing · event · place/service · person-match · information/research · compare/decide · monitor · other)
- target entity + **hard constraints** (must) vs **soft preferences** (rank)
- geography (city, area, radius, or "ships to me"), time window, budget
- depth mode: `quick` (~10 pages), `standard` (~30), `exhaustive` (~100, stops at saturation)
- Ask at most **2 clarifying questions**, and only if a hard constraint is missing and its absence would waste the run (e.g. size for apparel, budget + area for flats).

**Step 2: Answer schema.** Generate the result fields + verification rules for this query (e.g. hoodie: price, sizes-in-stock, licensed character, rating, delivery ETA; flat: rent, deposit, locality, commute mins, gender pref, food, move-in, owner/broker). Start from the templates in `intents.md` and extend per query.

**Step 3: Source plan.**
1. Ask site memory for cards matching category + city.
2. Discover more: web search "best sites/groups for <thing> in <city>", "<thing> <city> reddit", known aggregators, official directories.
3. Rank sources by expected yield × access cost × trust. Always include at least one **community** source (Reddit/FB/X) for p2p, events and person-match, and one **official/primary** source for buy and information intents.

**Step 4: Retrieval ladder** (per source, cheapest first):
1. Official/open API or feed (iCal, Shopify `products.json`, arXiv, YouTube…; Reddit `.json`/RSS was blocked from this IP in testing, so Reddit goes via browser unless API access is approved)
2. `http_fetch` with structured-data extraction
3. **Browser** in the user's Chrome (needed for login walls, JS-heavy pages, FB/IG/X/LinkedIn, big retailers)
4. **Ask the user** (login needed, CAPTCHA, group membership required). Never bypass.

Fan out the HTTP-tier sources to Haiku fetcher subagents in parallel. Browser sources run in the main session at human pace (pauses, page budget, per-site cap).

**Step 5: Extract.** Structured data first (JSON-LD Product/Event/Offer, embedded JSON). Fall back to LLM extraction from page text for unstructured posts (FB/Reddit/X). Every row keeps `source_url`, `fetched_at` and a quoted evidence snippet.

**Step 6: Verify** (Haiku verifier). For each shortlisted item: canonical/normalized URL resolves 200, title and price match, stock for the requested variant, event date in window and not cancelled (`eventStatus`), listing freshness (post age, "sold/rented" in comments), location within radius. Re-check right before presenting and timestamp it.

**Step 7: Safety + privacy screen.** Run `scam_signals` plus a Sonnet judgment on p2p, person-match and voucher results. Minimize PII. Drop off-limits categories.

**Step 8: Present.** Top N with: why it matches (constraints satisfied, preferences), verified link, price/date, freshness, risk flags, then alternates. End with a **coverage report** (sources checked, tier, results, failures and why, what the user could unlock, e.g. "join group X", "log in to LinkedIn"). For p2p and person-match, offer **drafted messages** the user can copy (suggesting a public meeting place and no advance payment).

**Step 9: Learn.** `site_card_update` with what worked (tier, URL pattern, data location, blocks). Offer to save as a monitor.

**Saturation rule for `exhaustive`:** stop when 2 consecutive new sources add less than 10% new unique results, or the page budget is hit. Report it.

---

## 6. Safety, legality, privacy (non-negotiable rules)

**Never automatic**: send/reply to messages · pay or approve a UPI collect request · enter OTP/PIN · share the user's phone/address/ID · join groups or follow accounts · post · purchase · solve CAPTCHAs · click links/attachments inside listings beyond reading the listing itself.

**Scam signals the screen must flag (India)**: advance or token payment before a visit/inspection · "army/CRPF officer transferred" sellers · "scan QR / approve request to *receive* money" · deep voucher discounts (>15–20%) or code revealed by screenshot · "owner abroad, keys by courier" rentals · same photos across localities · registration fees from "brokers" · new or empty accounts pushing WhatsApp/Telegram · price far below the baseline (Cashify/Renewed for used goods; locality median for rent).

**Off-limits categories**: stolen/IMEI-blocked phones, SIMs, weapons, drugs, accounts/data for sale, adult content. Voucher resale is shown only with a warning to check the issuer's T&Cs (many forbid resale), preferring legitimate exchanges.

**Platform conduct**: read-only, human-paced, the user's own session, per-site page caps, no bulk extraction from FB/IG/X/LinkedIn, stop on any block. (Their ToS ban automation even with a real session. Low volume reduces the risk but doesn't remove it. Recommend a dedicated Chrome profile.)

**Privacy (DPDP Act 2023; Rules notified Nov 2025, phasing in to ~May 2027)**: personal/domestic use is excluded. A **commercial** version makes the vendor a data fiduciary for third-party data it processes. Design for that now: all data local, phone/email redacted by default, retention limit (e.g. 30 days for p2p/person records), one-command purge, no third-party sharing.

---

## 7. Build plan (orchestrator + subagents)

The orchestrator (main session) plans, reviews diffs, runs spikes needing user interaction, and integrates. Implementation is done by subagents:

| Phase | Work | Agent model | Output / exit criterion |
|---|---|---|---|
| **P0 Spikes (desktop validation)** | S1 `claude --chrome` drives the Default profile: open Reddit + Google with `gl=in`, read results · S2 Chrome tools inside a foreground subagent and a background subagent · S3 minimal plugin with stdio MCP installs and runs in **Cowork** (zip upload) and Claude Code (`--plugin-dir`) · S4 does `command: node` resolve in Cowork (nvm path) or do we need an absolute path / bundled runtime? · S5 finish the fetch matrix | Orchestrator + user (S1–S4: permission prompts), Haiku (S5) | Written yes/no per spike. Architecture adjusted |
| **P1 scout-mcp core** | http_fetch + structured extraction, url_normalize/verify, SQLite schema, site cards, results store, run_log, dedupe | **Sonnet** (build), **Haiku** (fixtures + unit tests from saved HTML samples) | `npm test` green. Tools callable via MCP inspector |
| **P2 Skill + agents** | SKILL.md pipeline, references/*, 5 agent files, commands | **Sonnet** drafts, orchestrator reviews | Skill loads in both hosts. Dry run on 2 queries |
| **P3 Seed site memory** | Site cards for ~60 India sources across retail, events, marketplace, rentals, services, local directories (Justdial, Practo, Google Maps…), each live-checked for access tier | **Haiku** ×3 in parallel by category | `seeds/site-cards.json` with tier + last-verified date |
| **P4 Safety module** | scam_signals rules + tests, pii_minimize, off-limits list, safety-screen agent prompt | **Sonnet** | Red-team set of 30 scam/legit listings: ≥90% scams flagged, ≤10% false positives |
| **P5 Eval harness** | 30 queries across all intent families (incl. the 4 examples) + rubric: **link validity, constraint satisfaction, freshness, coverage, scam recall, time & pages used** | **Haiku** builds set and scorer, **Sonnet** as judge | Baseline scores recorded. Re-run after every change |
| **P6 Packaging** | plugin.json, .mcp.json, local marketplace.json, `claude plugin validate`, zip for Cowork upload, install guide | **Haiku** | Installs cleanly in Claude Code and Cowork on this Mac |
| **P7 Monitors** | monitor_add/run_diff + Desktop scheduled task recipe ("every morning 9:00, refresh flat-hunt monitor") | **Sonnet** | A monitor reports a correct diff across two runs |
| **P8 Productization (later)** | landing + marketplace repo, license-key gate for premium site packs and monitors, team sharing, DPDP compliance pack | n/a | After the evals show it's genuinely useful |

Sequencing: **P0 → (P1 ∥ P3 ∥ P4) → P2 → P5 → P6 → P7**. Expect roughly 1–2 working days of agent time for P0–P6 with orchestrator review between phases.

---

## 8. Acceptance tests on this Mac (end-to-end)

| # | Query | Pass if |
|---|---|---|
| T1 | "Winter hoodie with a cartoon print, size M, under ₹1500, deliverable to <city>" | ≥5 results, every link opens the exact product, size M confirmed in stock at check time, prices match |
| T2 | "Networking events and house parties in <city> this weekend" | ≥8 events, all dated in window, organizer link live, ≥1 community-sourced (Reddit/FB/X) item, no duplicates |
| T3 | "Used iPhone 14 under ₹35k near <area>" + "Amazon gift voucher at a discount" | listings <14 days old, price baseline shown, scam flags present where expected, voucher T&C warning shown |
| T4 | "Flatmate: female, veg, ≤₹18k, ≤30 min to <office>, move-in Feb" | posts from ≥2 of FB groups / Reddit / NoBroker, commute estimated, criteria match explained, drafts produced, no auto-messages |
| T5 | 5 unseen queries outside these families | engine produces a sensible schema + sources without new code |

---

## 9. Decisions needed from the user

1. **Home city/area** for testing (and office location for commute tests).
2. **Chrome profile** for the agent: Default ("Shubham", has the extension) or a new dedicated profile (recommended for account safety).
3. **Web search**: browser Google only (free), or add a paid API key (Brave ≈ $5/1k queries) for faster HTTP-tier discovery.
4. **Name** of the product/plugin.

## 10. Known risks

- Platform blocking and ToS (FB/IG/X/LinkedIn). Mitigated by human pace and the user's own session, but not eliminated.
- Claude in Chrome may block some sites or require per-site approval, so the first run on each site needs the user present.
- Usage limits: exhaustive runs consume the user's plan quota. Depth modes and page budgets control this.
- Anthropic platform changes (plugins/Cowork/Chrome). Keep scout-mcp host-agnostic so it can be ported.
- Prompt injection from listings/posts. Read-only tools, a never-do list, and treating page text as data mitigate it.
