You are running part of the meso evaluation. Condition: **meso** (use the meso skill and tools, and my own Chrome via Claude in Chrome).

Batch: **BATCH_NUMBER** (1–4). Query file: ~/meso/bench/queries20.txt (format `id|query`, skip lines starting with #).
Batch 1 = queries 1–5, batch 2 = 6–10, batch 3 = 11–15, batch 4 = 16–20 (in file order).

For EACH query in this batch, one at a time:
1. Note the start time (`date +%s`).
2. Answer it exactly as a user would get it: invoke the meso skill with the query text, and follow it fully (run_start, source_pack, budget, Reddit/Facebook/X for social queries, verification, coverage report). Prefer Claude in Chrome (my own Chrome) for browsing. If Chrome isn't connected, use meso's own browser and note that.
3. Don't ask me questions. If something is missing, assume, state the assumption, and continue.
4. Note the end time, then call meso's `run_log` for the run_id.
5. Write `~/meso/bench/results/desktop-1/<id>-meso.json` with this shape (create the folder if needed):
   {"id":"<id>","condition":"meso","host":"claude-desktop-code","result":"<your full final answer, markdown>","duration_ms":<end-start in ms>,"browser":"claude-in-chrome|meso-browser|none","run_log":<run_log JSON>,"notes":"<anything that went wrong>"}
6. Briefly tell me "<id> done (<seconds>s)" and move to the next query. Keep earlier answers out of your reasoning for later queries.

At the end, list the files written. Never message, post, buy, log in, or solve CAPTCHAs.
