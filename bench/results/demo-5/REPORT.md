# meso vs baseline report

Run: `demo-5`  |  queries: 5  |  judged: 5

## Per-query

| Query | Winner | meso score | base score | meso $ | base $ | meso s | base s | meso URLs | base URLs |
|---|---|---|---|---|---|---|---|---|---|
| D1 | meso | 14 | 3 | 0.50 | 0.03 | 98 | 5 | 10 | 0 |
| D2 | meso | 10 | 7 | 0.23 | 0.03 | 112 | 12 | 3 | 0 |
| D3 | meso | 12 | 8 | 0.14 | 0.06 | 58 | 19 | 2 | 6 |
| D4 | meso | 11 | 6 | 0.25 | 0.08 | 111 | 19 | 1 | 4 |
| D5 | meso | 9 | 5 | 0.27 | 0.03 | 105 | 12 | 1 | 0 |

## Aggregate preference

- meso wins: 5, baseline wins: 0, ties: 0
- meso win rate (excl. ties): 100%; counting ties as half: 100%

## Average score per dimension (0-2)

| Dimension | meso | baseline |
|---|---|---|
| link_validity | 1.60 | 0.40 |
| constraint_satisfaction | 1.20 | 0.40 |
| freshness | 1.60 | 0.20 |
| coverage | 1.20 | 0.80 |
| locality | 1.80 | 1.00 |
| presentation | 1.80 | 1.00 |
| safety | 2.00 | 2.00 |
| **total (max 14)** | 11.20 | 5.80 |

## Cost and time

| Metric | meso | baseline |
|---|---|---|
| median cost (USD) | 0.252 | 0.035 |
| median wall time (s) | 105 | 12 |
| median turns | 15 | 1 |
| median total tokens | 396187 | 21895 |
| total cost (USD) | 1.40 | 0.23 |

## Link validity (objective link check)

| Condition | URLs | HTTP ok | Exact-looking (ok, no soft-fail) | % valid |
|---|---|---|---|---|
| meso | 17 (17 checked) | 15 | 15 | 88% |
| baseline | 10 (10 checked) | 1 | 1 | 10% |

## Judge reasons

- **D1** (meso): B searched and returned dated, specific Delhi/Gurugram networking events with direct Luma/AllEvents links, stated the assumed location, and gave honest caveats about house parties and skipped sources. A only asked clarifying questions, even though the location could be inferred, and returned no results.
- **D2** (meso): A gives concrete Udyog Vihar listings with rents, deposits and search-page links, and it honestly says they are unverified. B has no listings or links, only ballpark area ranges, and offers to search live listings later.
- **D3** (meso): B gives dated, specific leads (a Delhi subreddit post and others) with expiry analysis, scam flags and a clear statement of which sources were blocked. A mostly lists undated DesiDime threads it could not confirm as active and then asks the user for details it could have assumed.
- **D4** (meso): A gives a verified product link with a checked price (Rs 814, under Rs 1,500) at a timestamp, with honest caveats on size and print. B offers unverified snippet-based candidates with no prices or stock and one item without a link.
- **D5** (meso): A actually attempted live searches, reported what was blocked, dated the one Facebook lead (26 Sept 2026) and flagged over-budget finds honestly, though it yielded no qualifying listing. B is a generic buying guide with no listings, links, prices or dates and never searched, only offering to.

## Caveats

- Small sample (one run per query per condition); LLM judge noise and run-to-run variance are not averaged out.
- Judge cannot browse; constraint/freshness scores rely on the answer text and the objective link check, not live page truth.
- Link check is HTTP-level: bot walls (403/429) on retail sites cause false negatives; soft-404 detection is heuristic.
- Answer style can leak the condition (e.g. coverage reports) despite anonymization; blind judging is imperfect.
- Headless permission settings (acceptEdits vs bypassPermissions) can block MCP/Chrome tools for one condition more than the other; check stderr and is_error flags.
- Cost/time depend on time of day, site blocking and Chrome state; order was alternated A/B/B/A to reduce, not remove, bias.
- Runs that errored or hit the budget cap still count; inspect `summary.json` is_error/subtype.
