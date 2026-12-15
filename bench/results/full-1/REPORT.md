# meso vs baseline report

Run: `full-1`  |  queries: 8  |  judged: 8

## Per-query

| Query | Winner | meso score | base score | meso $ | base $ | meso s | base s | meso URLs | base URLs |
|---|---|---|---|---|---|---|---|---|---|
| C3 | meso | 10 | 8 | 0.20 | 0.06 | 45 | 19 | 0 | 5 |
| I1 | meso | 12 | 8 | 0.40 | 0.06 | 74 | 18 | 0 | 7 |
| S3 | meso | 13 | 8 | 0.37 | 0.06 | 87 | 18 | 6 | 8 |
| T1 | baseline | 7 | 9 | 0.34 | 0.10 | 84 | 44 | 3 | 6 |
| T2 | meso | 11 | 4 | 0.26 | 0.02 | 109 | 5 | 4 | 0 |
| T3a | meso | 10 | 4 | 0.22 | 0.03 | 57 | 11 | 0 | 0 |
| T3b | meso | 13 | 6 | 0.20 | 0.03 | 69 | 9 | 4 | 0 |
| T4 | baseline | 6 | 9 | 0.21 | 0.03 | 99 | 12 | 3 | 0 |

## Aggregate preference

- meso wins: 6, baseline wins: 2, ties: 0
- meso win rate (excl. ties): 75%; counting ties as half: 75%

## Average score per dimension (0-2)

| Dimension | meso | baseline |
|---|---|---|
| link_validity | 0.75 | 0.63 |
| constraint_satisfaction | 1.38 | 0.88 |
| freshness | 1.50 | 0.63 |
| coverage | 1.25 | 0.75 |
| locality | 1.88 | 0.88 |
| presentation | 1.50 | 1.25 |
| safety | 2.00 | 2.00 |
| **total (max 14)** | 10.25 | 7.00 |

## Cost and time

| Metric | meso | baseline |
|---|---|---|
| median cost (USD) | 0.242 | 0.045 |
| median wall time (s) | 79 | 15 |
| median turns | 16 | 2 |
| median total tokens | 357284 | 43447 |
| total cost (USD) | 2.19 | 0.38 |

## Link validity (objective link check)

| Condition | URLs | HTTP ok | Exact-looking (ok, no soft-fail) | % valid |
|---|---|---|---|---|
| meso | 20 (20 checked) | 18 | 18 | 90% |
| baseline | 26 (26 checked) | 14 | 14 | 54% |

## Judge reasons

- **C3** (meso): A gives three concrete Amazon.in products with specific prices dated 15 Dec 2026, full specs, ratings, a stated delivery location (Gurugram/Delhi NCR) and honest caveats about thin search. It has no product links, though. B relies on undated affiliate roundups, leaves RAM and storage as 'check the listing', includes an over-budget option, and links only to blog pages.
- **I1** (meso): B gives a per-bank 1-year table with a dated source (Paisabazaar, 9 Dec 2026), states its assumptions and flags unverified items. A mixes in NBFCs and co-op banks with vague aggregator figures and no dates. B has no links, though, so link_validity is 0.
- **S3** (meso): A gives dated prices, distances from HSR, exact listing links, an explicit Bengaluru assumption and honest notes on what was blocked or unverified, and it labels the Rs 600 item as at the cap. B relies on unverified snippets with no dates, gives ambiguous ranges (Bhive 200-300), uses a stale 2024 date-parameter link, and leaves the myHQ credit-versus-rupee question unresolved.
- **T1** (baseline): A actually opened two cartoon-hoodie pages (₹1,209, under budget) and found them sold out in every size, so it avoids giving a dead buy link, and it labels unchecked links. B gives Amazon dp links with no verified price, size or stock, and its prices are not tied to any link, so none of its results is confirmed to meet the under-₹1500 and size M constraints.
- **T2** (meso): B used the Delhi location, searched Luma and allevents.in, and listed four dated Saturday events with times and venues. It also explained the blocked sources and flagged that the links were unverified. A asked the user for a city it could have assumed and returned no results.
- **T3a** (meso): A assumed Delhi, pulled concrete OLX listings with prices, areas, battery health and dates, and flagged scam risks, though it gives no per-listing links. B asked for the city and gave only generic advice and unverified ballpark prices.
- **T3b** (meso): B states its Delhi/India assumption and lists specific vouchers with discounts, exact product links and a check time (Woohoo 3%, Shotter 2.5%). A gives generic advice with no links or current offers, and asks the user which country they are in even though it could have assumed India.
- **T4** (baseline): A returns no usable match (three irrelevant, unverified Reddit snippets, leaked a [tool] placeholder, and ends by asking the user to act), while B gives a ready-to-post ad with the February 2027 move-in, Delhi areas with metro-based commute estimates to CP flagged as rough, and safety tips.

## Caveats

- Small sample (one run per query per condition); LLM judge noise and run-to-run variance are not averaged out.
- Judge cannot browse; constraint/freshness scores rely on the answer text and the objective link check, not live page truth.
- Link check is HTTP-level: bot walls (403/429) on retail sites cause false negatives; soft-404 detection is heuristic.
- Answer style can leak the condition (e.g. coverage reports) despite anonymization; blind judging is imperfect.
- Headless permission settings (acceptEdits vs bypassPermissions) can block MCP/Chrome tools for one condition more than the other; check stderr and is_error flags.
- Cost/time depend on time of day, site blocking and Chrome state; order was alternated A/B/B/A to reduce, not remove, bias.
- Runs that errored or hit the budget cap still count; inspect `summary.json` is_error/subtype.
