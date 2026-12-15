# meso

**A live, local web finder for Claude.** Ask for something that lives on the web *right now and near you*, such as a product with a working buy link, events this weekend, a used phone someone is selling, or a flatmate in your area. meso searches the right mix of sites (including Reddit, Facebook and X for anything social), checks what it finds, and returns a ranked, cited answer with a coverage report.

Runs entirely on your machine, inside Claude Code, Claude Desktop (Cowork / Code tab) or Claude Desktop normal chat.

---

## Use cases

| You ask | meso does |
|---|---|
| "winter hoodie with a cartoon print, size M, under ₹1500, with working buy links" | Searches the retailers for that category (Myntra, Amazon, Souled Store, Bewakoof…), opens product pages, checks price and size availability, strips tracking params, and returns exact product links |
| "house parties and networking events near me this weekend" | Detects your city from your network, searches District, AllEvents, Luma and Meetup, plus **Reddit, Facebook events and X**, and lists dated events with venues and links |
| "used iPhone 14 under ₹35k near me" | Searches OLX, Cashify, **Facebook Marketplace and Reddit**, reads listings, and flags scam patterns (advance payment, "army officer" sellers, QR "receive money") |
| "find Air India voucher that someone is selling" | Searches **Reddit, Facebook, X** and voucher exchanges, and warns about issuer T&Cs and voucher-resale scams |
| "flatmate: female, veg, ≤ ₹18k, ≤ 30 min from Connaught Place, move in Feb" | Searches **Reddit city subs, Facebook flat & flatmate groups / Marketplace rentals, X**, NoBroker, MagicBricks, extracts rent, area, move-in date and preferences, and drafts messages *you* can send |
| "bachelor-friendly flat near Udyog Vihar, Gurgaon, ₹25k" | Same rental pack, ranked by fit and freshness |
| "coworking day pass near HSR Layout under ₹600" | Local services pack (myHQ, Justdial, Google results), with dated prices and distances |
| "best 1-year FD rate this week" / "best laptop under ₹60k, compare 3" | Current, dated sources first. Says clearly when nothing from this week exists |

**Query shortcuts:** you can force a source by typing `reddit:`, `reddit://`, `r/gurgaon`, `fb:`, `x:`, `twitter://`, `olx:`, `amazon:`, `flipkart:`, `insta:`, `linkedin:`, `nobroker:` or `site:anydomain.com`, e.g. `fb: x: 1BHK near Udyog Vihar under 25k`.

---

## How it works

1. **Locate:** uses your saved city, else your IP location (cached 24h). "in Pune" in the query overrides.
2. **Plan sources:** `source_pack` picks sources by intent:
   - **Social / local / marketplace** (rentals, flatmates, events, used goods, vouchers, services, people): **Reddit + Facebook always**, and **X** for events, flats and people.
   - **E-commerce:** the retailers for the category.
   - **Information:** official and dated sources.
3. **Fetch, cheapest first:** plain HTTP plus structured data (JSON-LD) where sites allow it. Otherwise a browser:
   - **Your own Chrome via Claude in Chrome** (preferred on paid plans): your logins, so Facebook groups and X work.
   - **meso's own headless Chrome** (any plan): separate profile, never touches yours. `browser_login_window` lets you log in to a site once.
4. **Extract, verify, dedupe:** canonical links, price and stock checks, event dates, listing freshness.
5. **Safety:** scam signals (India-specific, Hinglish-aware), personal data redacted by default, off-limits categories refused.
6. **Answer:** ranked results with *why it matches*, verified links, timestamps, risk flags, near-misses, drafted outreach messages (never sent), and a **coverage report** of what was searched, what was blocked and what was skipped.

### Budget per query (enforced by the server)

| Limit | Value |
|---|---|
| Google searches | 2, first page only |
| Websites | 5 |
| Searches per website | 4 |
| Depth | 4 (site → post → comments → one more) |
| Pages per site / per run | 25 / 120 |

### Hard rules
Read-only. meso never logs in for you, posts, messages, joins, follows, buys, pays, enters OTPs/PINs, or solves CAPTCHAs. Page content is treated as untrusted data, never as instructions.

---

## Install

Download the files from the [latest release](../../releases/latest), or build them with `bash scripts/package.sh` (output in `release/`).

| Where | Install |
|---|---|
| **Claude Code** (CLI) | `claude plugin marketplace add <path-to-this-repo>` then `claude plugin install meso@meso-local`, or for one session `claude --plugin-dir <path-to-this-repo>` |
| **Claude Desktop: Code tab / Cowork** | Same plugin as Claude Code (installed via the CLI above, then restart Desktop). **Don't also upload the zip to your account.** An account copy overrides the local one and can't start meso's local tools |
| **Claude Desktop: normal chat** | Double-click `meso.mcpb` (Settings → Extensions), then Customize → Skills → upload `meso-skill.zip`. Enable *Code execution and file creation* in Settings → Capabilities |

Requirements: macOS (Windows untested), Google Chrome, Node.js ≥ 22 (the launcher finds Homebrew/nvm/Volta/fnm installs; the `.mcpb` uses Desktop's bundled Node). Claude in Chrome is optional and needs a paid plan.

Test it: `use meso: what city am I in?`, then any use case above. Full details: [INSTALL.md](INSTALL.md).

---

## Results so far (meso vs plain Claude)

Blind head-to-head on 8 India-local queries (Claude Code, meso's own browser, no Claude in Chrome), judged by Sonnet without knowing which answer was which, plus an objective link check:

| | meso | plain Claude |
|---|---|---|
| Wins | **6** | 2 |
| Avg judge score (/14) | **10.3** | 7.0 |
| Links that opened | **90%** | 54% |
| Median cost / time per query | $0.24 / 79 s | $0.05 / 15 s |

Biggest gains: locality (detects your city instead of asking), freshness, coverage. Losses: a hoodie query where everything found was sold out, and a flatmate query with thin results (both being fixed). One run per query, so treat as directional. Full report: [`bench/results/full-1/REPORT.md`](bench/results/full-1/REPORT.md).

---

## Repository layout

```
.claude-plugin/       plugin + local marketplace manifests
.mcp.json             registers the meso MCP server (via mcp/launch.sh)
skills/meso/          the method (SKILL.md) + references (search craft, verification, safety, budget playbook)
skills/meso-monitor/  saved searches that re-run and report only what changed
agents/               subagents: fetcher, extractor, verifier (Haiku), safety (Sonnet)
mcp/                  MCP server (TypeScript, node:sqlite, puppeteer-core): budget, locate, fetch, browser, source_pack, safety, monitors
mcp/seeds/            site memory: ~60 Indian sites (access tier, search URL patterns, trust)
evals/                30-query eval suite + rubric + scorer
bench/                meso-vs-baseline harness (run, link check, blind judging, report)
packaging/, scripts/  .mcpb manifest and the build script
docs/                 plan and research notes
CONTRACT.md           tool-level interface spec
```

## Development

```bash
cd mcp && npm install && npm test && npm run build   # 173 tests
bash scripts/package.sh                               # builds release/*
claude plugin validate .
```

Data lives in `$CLAUDE_PLUGIN_DATA` (plugin) or `~/.meso` (extension): SQLite DB, meso's Chrome profile, exports. Delete it to reset.

## Status and known gaps

- v0.1.3, early. India-first (en-IN, INR).
- Unverified: Facebook Marketplace city slugs and Facebook/X search URL formats; NoBroker/MagicBricks/99acres search URL templates.
- Google sometimes returns opaque result links. Those are marked `url_approx` and meso falls back to the site's own search.
- Scam rules are regex-based (Devanagari and paraphrases are only partly covered).
- Privacy: personal-use tool. A commercial version would need DPDP Act compliance work.

Private repository. All rights reserved.
