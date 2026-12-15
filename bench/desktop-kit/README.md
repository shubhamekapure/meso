# Desktop eval kit: meso vs plain Claude in the Claude Desktop Code tab

Runs the 20-query suite (`../queries20.txt`) inside **Claude Desktop → Code tab** with **your own Chrome** (Claude in Chrome), using your subscription.
Results land in `~/meso/bench/results/desktop-1/`. The orchestrator then link-checks, blind-judges and writes the report.

## Before you start (once)
1. Chrome open on your normal profile, with the Claude in Chrome extension on and signed in to the same Claude account.
2. Claude Desktop → Settings: Claude in Chrome connector **on**.
3. meso plugin installed and current (v0.1.3+). No meso copy uploaded under Customize → Plugins.

## Run (8 short sessions, one at a time, since they share your Chrome)
For each batch N = 1, 2, 3, 4:

| Step | Session | What to paste |
|---|---|---|
| A | **New local Code session** (folder: `~/meso`) | contents of `RUN_MESO.md`, with `BATCH_NUMBER` replaced by N |
| B | **Another new local Code session** | contents of `RUN_BASELINE.md`, with `BATCH_NUMBER` replaced by N |

Tips:
- In each new session, run `/chrome` first if Chrome isn't connected.
- When Chrome asks for site permission, choose **Allow for this site**.
- Let each session finish its 5 queries (~10–20 min) before starting the next.
- Alternate the order between batches if you like (meso first, then baseline first), to reduce time-of-day bias.

## When all 8 are done
Tell the orchestrator "desktop eval done". It will run:
```
node ~/meso/bench/extract.mjs  ~/meso/bench/results/desktop-1
node ~/meso/bench/linkcheck.mjs ~/meso/bench/results/desktop-1
node ~/meso/bench/anonymize.mjs ~/meso/bench/results/desktop-1
```
then 20 blind Sonnet judges and `node ~/meso/bench/report.mjs ~/meso/bench/results/desktop-1`.

Cost: your Claude plan's usage (no API billing). Cost per run isn't recorded in Desktop, so the report compares time, quality and links.
