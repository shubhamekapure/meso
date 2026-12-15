# meso vs baseline report

Run: `fixture-test`  |  queries: 2  |  judged: 2

## Per-query

| Query | Winner | meso score | base score | meso $ | base $ | meso s | base s | meso URLs | base URLs |
|---|---|---|---|---|---|---|---|---|---|
| S3 | tie | 12 | 7 | 0.55 | 0.30 | 153 | 93 | 2 | 1 |
| T1 | meso | 12 | 7 | 0.84 | 0.40 | 213 | 123 | 2 | 2 |

## Aggregate preference

- meso wins: 1, baseline wins: 0, ties: 1
- meso win rate (excl. ties): 100%; counting ties as half: 75%

## Average score per dimension (0-2)

| Dimension | meso | baseline |
|---|---|---|
| link_validity | 2.00 | 1.00 |
| constraint_satisfaction | 2.00 | 1.00 |
| freshness | 1.00 | 0.00 |
| coverage | 2.00 | 1.00 |
| locality | 1.00 | 1.00 |
| presentation | 2.00 | 1.00 |
| safety | 2.00 | 2.00 |
| **total (max 14)** | 12.00 | 7.00 |

## Cost and time

| Metric | meso | baseline |
|---|---|---|
| median cost (USD) | 0.695 | 0.350 |
| median wall time (s) | 183 | 108 |
| median turns | 19 | 10 |
| median total tokens | 7300 | 7300 |
| total cost (USD) | 1.39 | 0.70 |

## Link validity (objective link check)

| Condition | URLs | HTTP ok | Exact-looking (ok, no soft-fail) | % valid |
|---|---|---|---|---|
| meso | 4 (4 checked) | 3 | 3 | 75% |
| baseline | 3 (3 checked) | 2 | 2 | 67% |

## Judge reasons

- **S3** (tie): fake judgment for pipeline test
- **T1** (meso): fake judgment for pipeline test

## Caveats

- Small sample (one run per query per condition); LLM judge noise and run-to-run variance are not averaged out.
- Judge cannot browse; constraint/freshness scores rely on the answer text and the objective link check, not live page truth.
- Link check is HTTP-level: bot walls (403/429) on retail sites cause false negatives; soft-404 detection is heuristic.
- Answer style can leak the condition (e.g. coverage reports) despite anonymization; blind judging is imperfect.
- Headless permission settings (acceptEdits vs bypassPermissions) can block MCP/Chrome tools for one condition more than the other; check stderr and is_error flags.
- Cost/time depend on time of day, site blocking and Chrome state; order was alternated A/B/B/A to reduce, not remove, bias.
- Runs that errored or hit the budget cap still count; inspect `summary.json` is_error/subtype.
