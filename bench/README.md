# meso vs plain Claude benchmark

Compares `claude -p` with `--plugin-dir ~/meso` (meso) against the same command without the plugin (baseline) on 8 live local-web queries (`queries.txt`). Both get `--chrome` and Claude's built-in web search.

## Prerequisites
- Claude Code logged in with claude.ai (`claude auth login --claudeai`), NOT API-key auth (Chrome needs it). run.sh checks `claude auth status`.
- Chrome running with the Claude in Chrome extension.
- meso must NOT be installed globally (the baseline would load it too); run.sh warns.
- Node 18+.

## Run (your own terminal, or `! bash ~/meso/bench/run.sh` inside Claude Code)
```
bash ~/meso/bench/run.sh --dry-run            # preview commands
bash ~/meso/bench/run.sh --only T1            # smoke test one query (2 runs)
bash ~/meso/bench/run.sh                      # full run
```
Options: `--conditions meso|baseline|both`, `--only <qid>`, `--permission-mode`, `--model`, `--max-budget-usd`, `--pause`. Env: `PERMISSION_MODE` (default acceptEdits), `MODEL`, `MAX_BUDGET` (default 2), `PAUSE` (60), `MESO_PLUGIN_DIR`.

Permissions: in headless `-p` mode there is nobody to approve tool prompts. With acceptEdits, MCP and Chrome tools may be denied. If runs come back empty/denied (check `results/<ts>/*.stderr` and `is_error` in summary), re-run with `PERMISSION_MODE=bypassPermissions` (only on a machine you are comfortable with) or add allow rules for `mcp__*` and the chrome tools to your settings. Apply the same to both conditions (run.sh already does).

Order is alternated per query (meso,baseline / baseline,meso / ...) with a 60s pause between runs.

## Then
```
D=~/meso/bench/results/<timestamp>
node ~/meso/bench/extract.mjs $D        # summary.json
node ~/meso/bench/linkcheck.mjs $D      # linkcheck.json (network, ~2s/domain)
node ~/meso/bench/anonymize.mjs $D      # pairs/ + key.json
```
Then hand `<timestamp>` back to the orchestrator (tell it the path). It runs blind Sonnet judges per `judge.md` into `$D/judgments/`, then `node bench/report.mjs $D` produces `REPORT.md`. Zip `$D` if it must be moved (do not edit it).

## Cost and time
Up to 8 x 2 x $2 = $32 hard cap (typically $5-15). Each run is roughly 2-10 min; plus 60s pauses; expect 1.5-3 hours total. Use `--only` first.

## Offline test
`bash bench/test-fixtures/run-pipeline-test.sh` exercises extract, anonymize, fake judgments and report on fixtures.
