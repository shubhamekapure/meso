# Contributing to meso

Thanks for helping. The most valuable contributions are **site cards, cities, scam rules and eval queries**. All are small, testable, and do not need deep knowledge of the codebase.

By participating you agree to the [Code of Conduct](CODE_OF_CONDUCT.md). Security issues go through [SECURITY.md](SECURITY.md), not public issues.

## Dev setup

Requirements: Node.js >= 22, Google Chrome (only for live browser checks), the `claude` CLI (for plugin validation), `zip`.

```bash
git clone https://github.com/shubhamekapure/meso.git && cd meso
cd mcp && npm install && npm test && npm run build   # tests are offline; build bundles mcp/dist/index.js
cd .. && bash scripts/package.sh                      # builds release/*
claude plugin validate .
claude --plugin-dir .                                 # try your checkout in a session
```

`mcp/dist/index.js` is committed so users never run `npm install`. **If you change anything under `mcp/src` or `mcp/seeds`, run `npm run build` and commit the result.** CI fails when the bundle is stale.

## Repo map

| Path | What lives here |
|---|---|
| `mcp/src/` | MCP server: `budget.ts`, `fetch.ts`, `browser.ts`, `sourcepack.ts`, `sitecards.ts`, `urls.ts`, `locate.ts`, `results.ts`, `db.ts`, `server.ts` |
| `mcp/src/safety/` | `scam.ts`, `pii.ts`, `category.ts` |
| `mcp/seeds/site-cards.json` | Site memory loaded into SQLite on first start |
| `mcp/test/` | vitest tests, fixtures in `mcp/test/fixtures/`, red-team cases in `mcp/test/safety/redteam.ts` |
| `skills/`, `agents/` | The method and subagents (prompts, no code) |
| `evals/` | 30-query suite (`queries.json`), `rubric.md`, `score.mjs` |
| `bench/` | meso vs plain Claude harness |
| `CONTRACT.md` | Tool-level interface spec. If it disagrees with `docs/PLAN.md`, the contract wins |

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how the pieces fit.

## Add a site card

Site cards live in `mcp/seeds/site-cards.json` (an array). Add an entry:

```json
{
  "domain": "example.in",
  "name": "Example India",
  "categories": ["rentals", "marketplace"],
  "cities": ["*"],
  "tier": "http-partial",
  "search_url_template": "https://example.in/search?q={q}&city={city}",
  "data_locations": ["jsonld", "dom"],
  "login_required": false,
  "notes": "Search pages render server-side. Listing price is in the first card. Beware of promoted listings.",
  "trust": "medium",
  "block_history": [],
  "success_count": 0,
  "fail_count": 0,
  "last_verified": "2026-12-15"
}
```

Rules:
- `tier` is one of `http`, `http-partial`, `browser`, `login`. Test with plain HTTP first; use `browser` only if HTTP fails or returns a bot page.
- `trust` is `high`, `medium` or `low`. `cities` is a list of canonical city keys or `["*"]`.
- Use `{q}` and `{city}` placeholders; only add a template you have opened in a browser. Put anything unverified in `notes`.
- Set `last_verified` to the date you checked. Do not include cookies, account details or personal data.
- Run `cd mcp && npm test && npm run build`, and commit `mcp/dist`.

Sites also need an entry in the source planner (`SITES` map in `mcp/src/sourcepack.ts`) if they should appear in `source_pack` results.

## Add a source pack or city

City handling lives in `mcp/src/sourcepack.ts`:

1. Add the city and its aliases to `CITY_ALIASES` (for example `lucknow: ["lucknow"]`).
2. Add local subreddits to `SUBS`.
3. Add the city to `FB_SLUGS` only if you have verified the Facebook Marketplace slug.
4. Add tests in `mcp/test/sourcepack.test.ts`: the alias resolves, the subreddit appears in the Reddit source, and generated URLs are correctly encoded. `source_pack` is deterministic and makes no network calls, so tests stay offline.
5. For a whole new locale (non-India), open an issue first so we can agree on currency, language and site lists.

## Improve scam rules

Rules are regex-based in `mcp/src/safety/scam.ts`.

1. Add a failing case to `mcp/test/safety/redteam.ts` (`label: "scam"` for a message that should be flagged, `label: "legit"` for one that must not be). Use realistic text, including Hinglish and misspellings.
2. Change the rule until the case passes.
3. Add focused assertions in `mcp/test/safety/scam.test.ts` (including a negation test such as "no advance needed").
4. Run `npm test`. Do not make existing legit cases flag: false positives hurt users too.

## Add eval queries and run the benchmark

- Eval queries are in `evals/queries.json` with `hard_constraints`, `pass_criteria` and `adversarial` fields. Follow the existing entries and `evals/rubric.md`. Run procedure: `evals/run-eval.md`; summarize with `node evals/score.mjs`.
- The meso vs baseline benchmark is in `bench/`. Preview with `bash bench/run.sh --dry-run`, try one query with `--only T1`. Full instructions: [bench/README.md](bench/README.md). Do not commit results that contain personal data.

## Coding standards

- TypeScript strict, ESM. `npm run typecheck` must pass.
- Tests use vitest. **No network in unit tests**; use fixtures in `mcp/test/fixtures/`.
- Keep `mcp/` host-agnostic (no Claude-specific APIs beyond reading env vars).
- Never create a top-level `bin/` directory (Cowork refuses such plugins).
- Keep meso read-only: no code paths that log in, post, message, buy or solve CAPTCHAs.
- Changing a tool signature or budget rule? Update `CONTRACT.md` in the same PR.

## Commits and pull requests

- Small, focused PRs. Imperative commit subjects, for example `Add Lucknow to source pack`. Prefix with an area when helpful (`sourcepack:`, `safety:`, `docs:`).
- Fill in the PR template, add a line under "Unreleased" in [CHANGELOG.md](CHANGELOG.md).
- CI (typecheck, tests, build, bundle freshness, shell syntax) must be green.

## Good first issues

- Add a site card for a site you use (with a verified search URL).
- Add a city and its subreddits to the source pack.
- Add red-team scam cases for new fraud patterns (Devanagari, paraphrases).
- Write eval queries for a non-Indian city.
- Verify Facebook Marketplace city slugs and NoBroker/MagicBricks/99acres URL templates.
- Improve docs, screenshots or the demo prompts in [docs/USE_CASES.md](docs/USE_CASES.md).
