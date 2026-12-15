<div align="center">

# meso

**Web search for Claude that goes a layer deeper: it opens sites, searches inside them and reads the posts and comments.**

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![CI](https://img.shields.io/github/actions/workflow/status/shubhamekapure/meso/ci.yml?branch=main&label=CI)](https://github.com/shubhamekapure/meso/actions/workflows/ci.yml)
[![Version](https://img.shields.io/badge/version-0.1.8-informational.svg)](CHANGELOG.md)
[![Claude plugin](https://img.shields.io/badge/Claude-plugin-d97757.svg)](INSTALL.md)
[![Node >=22](https://img.shields.io/badge/node-%3E%3D22-339933.svg)](https://nodejs.org)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

</div>

<!-- DEMO VIDEO: docs/assets/meso-demo.mp4 (poster: meso-demo-poster.png; square and vertical cuts alongside) -->
<p align="center">
  <a href="docs/assets/meso-demo.mp4"><img src="docs/assets/meso-demo.gif" alt="meso demo: watch the 75-second video" width="720"></a>
</p>

**What it does**

- Finds live, local answers: products with working buy links, events, used goods, flatmates, rentals and local services.
- Goes past search snippets: opens up to 5 sites plus 2 Google searches per query, searches inside each site and follows into posts and comments (depth 4).
- Detects your location, checks the links and prices it returns, screens for scams and reports what it covered.

**Why "meso"?** The troposphere is where weather happens, the stratosphere sits above it, and the mesosphere is the layer beyond both. meso goes one layer past ordinary web search:

```
troposphere   = search snippets
stratosphere  = opened pages
mesosphere    = inside sites, posts & comments   <- meso
```

meso is a Claude plugin, usable by anyone anywhere. It runs on your machine inside Claude Code, Claude Desktop (Cowork / Code tab) or Claude Desktop normal chat.

> **Works everywhere, tuned first for India.** Location detection, the browsing budget, Reddit/Facebook/X search, retail search, verification and the scam screen work in any country. The built-in site memory (~60 Indian sites), city-to-subreddit mappings and some scam rules are deepest for India today, and prices default to INR. Elsewhere meso leans on Google, Reddit, Facebook, X and generic retailers until site packs for your region exist. Contributions of site packs and cities are very welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).

## meso vs ordinary web search

| | Ordinary web search | meso |
|---|---|---|
| Depth | Result snippets | Opened pages, verified |
| Passes | Single pass | In-site search, then depth-4 follow-through (site, post, comments, one more) |
| Location | Asked, or ignored | Detected (saved city, else IP) |
| Social sources | Optional, if you ask | Always attempted for social queries (Reddit, Facebook; X for events, flats, people), readable via Claude in Chrome or personal browser mode |
| Limits | No budget | Enforced budget: 2 Google searches, 5 sites |
| Links | Unverified | Checked: canonical, price, live status, dates |

## Why meso?

- **Local by default.** It detects your city (saved city, else IP location) instead of asking, and puts "near me" first.
- **Links that work.** Canonical links, price checks, live link status, event dates and listing freshness are verified. In our India-local benchmark, 90% of meso's links opened vs 54% for plain Claude.
- **Social sources included.** For rentals, flatmates, events, used goods, vouchers and services, Reddit and Facebook are always attempted (readable via Claude in Chrome or personal browser mode), and X for events, flats and people.
- **Bounded and safe.** A server-enforced browsing budget, scam screening (rules deepest for India), personal data redacted by default, read-only behavior, and everything runs locally.

## Quickstart (30 seconds)

```bash
git clone https://github.com/shubhamekapure/meso.git && cd meso
claude --plugin-dir .          # try it for one session
```

Then ask: `use meso: what city am I in?` and try `used road bike under $400 in Berlin` or `used iPhone 14 under ₹35k near me`.

For a permanent install, Desktop and other options see [Install](#install) and [INSTALL.md](INSTALL.md). Requires Node.js 22+ and Google Chrome.

## What can it do?

| You ask | meso does |
|---|---|
| "used road bike under $400 in Berlin" | Searches Reddit, Facebook Marketplace and X plus Google, reads listings, checks price against the budget and flags scam patterns |
| "tech meetups in London next week" | Searches Meetup, Luma and Google plus Reddit, Facebook events and X, and lists dated events with venues and links |
| "apartment near Shoreditch under £1,800 with a flatmate" | Searches Reddit, Facebook groups and X plus Google, extracts rent, area, move-in date and preferences, and drafts messages *you* can send |
| "best price for Sony WH-1000XM5 in stock" | Searches retailers, opens product pages, checks price, strips tracking params, and returns exact product links |
| "winter hoodie with a cartoon print, size M, under ₹1500" | Searches Myntra, Amazon, Souled Store, Bewakoof, checks price, returns exact product links |
| "house parties and networking events near me this weekend" | Detects your city, searches District, AllEvents, Luma and Meetup, plus **Reddit, Facebook events and X** |
| "used iPhone 14 under ₹35k near me" | Searches OLX, Cashify, **Facebook Marketplace and Reddit**, and flags scams (advance payment, "army officer" sellers, QR "receive money") |
| "find Air India voucher that someone is selling" | Searches **Reddit, Facebook, X** and voucher exchanges, and warns about issuer T&Cs and voucher-resale scams |
| "flatmate: female, veg, ≤ ₹18k, ≤ 30 min from Connaught Place, move in Feb" | Searches **Reddit city subs, Facebook flat and flatmate groups, X**, NoBroker, MagicBricks, and extracts rent, area, move-in date and preferences |
| "coworking day pass near HSR Layout under ₹600" | Local services pack (myHQ, Justdial, Google results), with dated prices and distances |
| "best 1-year FD rate this week" / "best laptop under ₹60k, compare 3" | Current, dated sources first. Says clearly when nothing from this week exists |

Outside India, results rely more on Google, Reddit, Facebook, X and generic retailers until site packs are added. More examples: [docs/USE_CASES.md](docs/USE_CASES.md).

**Query shortcuts:** you can force a source by typing `reddit:`, `reddit://`, `r/gurgaon`, `fb:`, `x:`, `twitter://`, `olx:`, `amazon:`, `flipkart:`, `insta:`, `linkedin:`, `nobroker:` or `site:anydomain.com`, e.g. `fb: x: 1BHK near Udyog Vihar under 25k`.


## How it works

```mermaid
flowchart LR
  Q[Your query] --> L[locate<br/>saved city or IP]
  L --> SP[source_pack<br/>sources by intent]
  SP --> F{Fetch ladder}
  F --> H[1. Plain HTTP + JSON-LD]
  H -->|blocked or JS-only| B[2. Browser:<br/>your Chrome via Claude in Chrome<br/>or meso's own Chrome]
  H --> X
  B --> X[Extract, verify, dedupe]
  X --> S[Safety:<br/>scam signals, PII redaction,<br/>category check]
  S --> A[Ranked answer<br/>+ coverage report]
  BUD[(Budget, enforced<br/>by the server)] -.-> F
```

1. **Locate:** uses your saved city, else your IP location (cached 24h). "in Pune" in the query overrides.
2. **Plan sources:** `source_pack` picks sources by intent:
   - **Social / local / marketplace** (rentals, flatmates, events, used goods, vouchers, services, people): **Reddit + Facebook always**, and **X** for events, flats and people.
   - **E-commerce:** the retailers for the category.
   - **Information:** official and dated sources.
3. **Fetch, cheapest first:** plain HTTP plus structured data (JSON-LD) where sites allow it. Otherwise a browser:
   - **Your own Chrome via Claude in Chrome** (preferred on paid plans): your logins, so Facebook groups and X work.
   - **meso's own headless Chrome** (any plan): separate profile, never touches yours. `browser_login_window` lets you log in to a site once.
4. **Extract, verify, dedupe:** canonical links, price checks, event dates, listing freshness.
5. **Safety:** scam signals (rules deepest for India, Hinglish-aware), personal data redacted by default, off-limits categories refused.
6. **Answer:** ranked results with *why it matches*, verified links, timestamps, risk flags, near-misses, drafted outreach messages (never sent), and a **coverage report** of what was searched, what was blocked and what was skipped.

Deeper dive: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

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

## Install

Download the files from the [latest release](https://github.com/shubhamekapure/meso/releases/latest), or build them with `bash scripts/package.sh` (output in `release/`).

| Where | Install |
|---|---|
| **Claude Code** (CLI) | `claude plugin marketplace add shubhamekapure/meso` then `claude plugin install meso@meso-local`, or for one session `claude --plugin-dir <path-to-this-repo>` |
| **Claude Desktop: Code tab / Cowork** | Same plugin as Claude Code (installed via the CLI above, then restart Desktop). **Don't also upload the zip to your account.** An account copy overrides the local one and can't start meso's local tools |
| **Claude Desktop: normal chat** | Double-click `meso.mcpb` (Settings → Extensions), then Customize → Skills → upload `meso-skill.zip`. Enable *Code execution and file creation* in Settings → Capabilities |

Requirements: macOS (Windows untested), Google Chrome, Node.js ≥ 22 (the launcher finds Homebrew/nvm/Volta/fnm installs; the `.mcpb` uses Desktop's bundled Node). Claude in Chrome is optional and needs a paid plan.

Test it: `use meso: what city am I in?`, then any use case above. Full details: [INSTALL.md](INSTALL.md).

## Results so far (meso vs plain Claude)

Blind head-to-head on 8 India-local queries (the benchmark was run on India queries only) (Claude Code, meso's own browser, no Claude in Chrome), judged by Sonnet without knowing which answer was which, plus an objective link check:

| | meso | plain Claude |
|---|---|---|
| Wins | **6** | 2 |
| Avg judge score (/14) | **10.3** | 7.0 |
| Links that opened | **90%** | 54% |
| Median cost / time per query | $0.24 / 79 s | $0.05 / 15 s |

Biggest gains: locality (detects your city instead of asking), freshness, coverage. Losses: a hoodie query where everything found was sold out, and a flatmate query with thin results (both being fixed). One run per query, so treat as directional. Full report: [`bench/results/full-1/REPORT.md`](bench/results/full-1/REPORT.md).

Reproduce or extend it: [bench/README.md](bench/README.md).

## Roadmap

Highlights (full list in [ROADMAP.md](ROADMAP.md)): more cities, locales and site packs beyond India, more site cards, Facebook/X URL verification, parallel browser fetching, scheduled monitors, better scam detection, Windows support, a demo video, and a repeated-run benchmark v2.

## Contributing

Contributions are very welcome, especially **site cards, new cities, scam rules and eval queries**. Start with [CONTRIBUTING.md](CONTRIBUTING.md) and look for issues labelled `good first issue`. Please read the [Code of Conduct](CODE_OF_CONDUCT.md). Security issues: see [SECURITY.md](SECURITY.md).

```bash
cd mcp && npm install && npm test && npm run build
bash scripts/package.sh                               # builds release/*
claude plugin validate .
```

## FAQ

**Is it private?** meso runs locally. Its data (SQLite DB, meso's Chrome profile, exports) lives in `$CLAUDE_PLUGIN_DATA` (plugin) or `~/.meso` (extension); delete it to reset. meso's own Chrome uses a separate profile and never uses your Chrome profile unless you connect Claude in Chrome. The only plain request it makes for location is an IP lookup (ipinfo.io, falling back to ipapi.co) when you have no saved city. Personal data in results is redacted by default.

**Is this allowed by site terms?** meso is read-only: it honors robots.txt for page fetches (`browser_search_google` is a user-initiated search, like typing into the browser, and is exempt), rate-limits per domain, and never logs in for you, posts, messages or buys. You are responsible for following the terms of the sites you use it on. It is a personal-use tool; a commercial version would need DPDP Act compliance work.

**What is personal browser mode?** An opt-in setting (`browser_mode: personal`; say "meso: enable personal browser mode") for reading Reddit, Facebook, X, OLX and similar sites with meso's own Chrome. robots.txt is a convention for crawlers; in personal mode meso acts as your own browser: each page load is triggered by your request, low-volume and human-paced under the hard budget, in a dedicated profile where you log in yourself (`browser_login_window`; check with `browser_session_status`). It is off by default, read-only (no posting, forms, CAPTCHA solving), and `http_fetch` still respects robots.txt. You are responsible for complying with each site's terms.

**Which Claude plans work?** The meso Chrome tier works on any plan. Claude in Chrome (your own logins, best for Facebook groups and X) needs a paid plan and is optional.

**Does it work outside India?** Yes. Location detection, the budget, Reddit/Facebook/X search, verification and the scam screen are not country-specific. The built-in site memory (~60 Indian sites), city-to-subreddit mappings and some scam rules are India-first, and prices default to INR (change `currency` in the profile). Elsewhere, expect more reliance on Google, Reddit, Facebook, X and generic retailers, and the retail pack's built-in query hints and retailers lean Indian. The benchmark below was India-only. Site packs and cities for other regions are on the [roadmap](ROADMAP.md) and very welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).

**Why the name?** The mesosphere sits above the troposphere and stratosphere. meso goes a layer beyond ordinary search: past snippets (troposphere) and opened pages (stratosphere) into sites, posts and comments.

**Known gaps:**
- v0.1.8, early.
- Unverified: Facebook Marketplace city slugs and Facebook/X search URL formats; NoBroker/MagicBricks/99acres search URL templates.
- Google sometimes returns opaque result links. Those are marked `url_approx` and meso falls back to the site's own search.
- Scam rules are regex-based (Devanagari and paraphrases are only partly covered).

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
docs/                 architecture, use cases, plan and research notes
CONTRACT.md           tool-level interface spec
```

## Acknowledgements

Built on [Claude Code](https://claude.com/claude-code), the [Model Context Protocol](https://modelcontextprotocol.io), [puppeteer-core](https://pptr.dev), [esbuild](https://esbuild.github.io), [vitest](https://vitest.dev) and the Reddit, Facebook and X communities whose public posts make local search useful.

## License

[MIT](LICENSE) © 2026 meso contributors
