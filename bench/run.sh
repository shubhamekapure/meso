#!/usr/bin/env bash
# Head-to-head: claude + meso plugin vs plain claude. Run from YOUR shell (needs network + Chrome).
set -u
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PLUGIN_DIR="${MESO_PLUGIN_DIR:-$(dirname "$HERE")}"
PERMISSION_MODE="${PERMISSION_MODE:-acceptEdits}"  # headless may need bypassPermissions or allow rules for MCP/chrome tools
MODEL="${MODEL:-}"
MAX_BUDGET="${MAX_BUDGET:-2}"
PAUSE="${PAUSE:-60}"
CLAUDE_BIN="${CLAUDE_BIN:-claude}"
ONLY=""; CONDS="both"; DRY=0; SKIP_CHECKS=0

while [ $# -gt 0 ]; do
  case "$1" in
    --only) ONLY="$2"; shift 2;;
    --conditions) CONDS="$2"; shift 2;;
    --dry-run) DRY=1; shift;;
    --skip-checks) SKIP_CHECKS=1; shift;;
    --permission-mode) PERMISSION_MODE="$2"; shift 2;;
    --out) BENCH_OUT="$2"; shift 2;;
    --no-chrome) NO_CHROME=1; shift;;
    --queries) QUERIES_FILE="$2"; shift 2;;
    --installed) USE_INSTALLED=1; shift;;
    --model) MODEL="$2"; shift 2;;
    --max-budget-usd) MAX_BUDGET="$2"; shift 2;;
    --pause) PAUSE="$2"; shift 2;;
    -h|--help) sed -n '2,3p' "$0"; echo "Flags: --only QID --conditions meso|baseline|both --dry-run --skip-checks --permission-mode M --model M --max-budget-usd N --pause SECS"; exit 0;;
    *) echo "unknown arg: $1" >&2; exit 2;;
  esac
done
case "$CONDS" in meso|baseline|both) ;; *) echo "bad --conditions" >&2; exit 2;; esac

if [ "$DRY" = 0 ] && [ "$SKIP_CHECKS" = 0 ]; then
  command -v "$CLAUDE_BIN" >/dev/null || { echo "claude not found" >&2; exit 1; }
  AUTH="$("$CLAUDE_BIN" auth status 2>&1 || true)"
  if ! echo "$AUTH" | grep -q '"loggedIn": *true'; then echo "ERROR: claude is not logged in. Run: claude auth login --claudeai" >&2; exit 1; fi
  if echo "$AUTH" | grep -q '"authMethod": *"api_key"'; then
    echo "ERROR: claude is using API-key auth; Claude in Chrome needs a claude.ai login (claude auth login --claudeai). Override with --skip-checks." >&2; exit 1; fi
  pgrep -if "Google Chrome" >/dev/null 2>&1 || echo "WARNING: Google Chrome does not appear to be running (with the Claude in Chrome extension); --chrome tools will fail." >&2
  if "$CLAUDE_BIN" plugin list 2>/dev/null | grep -qi meso; then
    echo "WARNING: meso appears installed globally; the baseline would also load it. Uninstall/disable it first (claude plugin uninstall meso)." >&2; fi
fi

TS="$(date +%Y%m%d-%H%M%S)"
OUT="${BENCH_OUT:-$HERE/results/$TS}"
[ "$DRY" = 1 ] || mkdir -p "$OUT"
# Run claude from an empty dir so the repo's .mcp.json/project settings never leak into either condition.
WORKDIR="$(mktemp -d /tmp/meso-bench-cwd.XXXXXX)"; cd "$WORKDIR"

QIDS=(); QTXT=()
while IFS='|' read -r id text; do
  case "$id" in ''|\#*) continue;; esac
  [ -n "$ONLY" ] && [ "$id" != "$ONLY" ] && continue
  QIDS+=("$id"); QTXT+=("$text")
done < "${QUERIES_FILE:-$HERE/queries.txt}"
[ ${#QIDS[@]} -gt 0 ] || { echo "no queries selected" >&2; exit 1; }

build_cmd() { # cond text -> sets CMD array
  P="$2"; [ "$1" = meso ] && P="Use the meso skill for this request. $2"
  CMD=("$CLAUDE_BIN" -p "$P" $([ "${NO_CHROME:-0}" = 1 ] && echo --no-chrome || echo --chrome) --output-format json --no-session-persistence
       --permission-mode "$PERMISSION_MODE" --max-budget-usd "$MAX_BUDGET")
  [ -n "$MODEL" ] && CMD+=(--model "$MODEL")
  # Same base tools for both conditions (web search/fetch, Chrome, reading files, subagents).
  CMD+=(--allowedTools "WebSearch" "WebFetch" "Read" "Glob" "Grep" "Agent" "mcp__claude-in-chrome")
  if [ "${USE_INSTALLED:-0}" = 1 ]; then
    # meso is installed for the user: baseline must have it disabled; meso uses the installed copy.
    if [ "$1" = meso ]; then CMD+=(--allowedTools "mcp__plugin_meso_meso" "Skill")
    else CMD+=(--settings '{"enabledPlugins":{"meso@meso-local":false}}'); fi
  else
    # Disable any user-installed meso so only the repo copy (meso) or nothing (baseline) is loaded.
    CMD+=(--settings '{"enabledPlugins":{"meso@meso-local":false}}')
    [ "$1" = meso ] && CMD+=(--plugin-dir "$PLUGIN_DIR" --allowedTools "mcp__plugin_meso_meso" "Skill")
  fi
}

ORDER_MB=(meso baseline); ORDER_BM=(baseline meso)
RUNS=(); i=0
for idx in "${!QIDS[@]}"; do
  if [ $((idx % 2)) -eq 0 ]; then ord=("${ORDER_MB[@]}"); else ord=("${ORDER_BM[@]}"); fi
  for c in "${ord[@]}"; do
    [ "$CONDS" != both ] && [ "$CONDS" != "$c" ] && continue
    RUNS+=("$idx:$c")
  done
done

n=${#RUNS[@]}; k=0
for r in "${RUNS[@]}"; do
  idx="${r%%:*}"; c="${r##*:}"; qid="${QIDS[$idx]}"; k=$((k+1))
  build_cmd "$c" "${QTXT[$idx]}"
  if [ "$DRY" = 1 ]; then
    printf '[%d/%d] %s %s: ' "$k" "$n" "$qid" "$c"; printf '%q ' "${CMD[@]}"; echo; continue
  fi
  echo "[$k/$n] $qid $c ..."
  s=$(date +%s)
  "${CMD[@]}" > "$OUT/$qid-$c.json" 2> "$OUT/$qid-$c.stderr" < /dev/null
  rc=$?; e=$(date +%s)
  echo "{\"qid\":\"$qid\",\"cond\":\"$c\",\"exit\":$rc,\"wall_s\":$((e-s))}" >> "$OUT/timings.jsonl"
  echo "   exit=$rc wall=$((e-s))s"
  [ "$k" -lt "$n" ] && sleep "$PAUSE"
done
[ "$DRY" = 1 ] && { echo "(dry run: nothing executed)"; exit 0; }
echo "Done. Results: $OUT"
echo "Next: node $HERE/extract.mjs $OUT && node $HERE/linkcheck.mjs $OUT && node $HERE/anonymize.mjs $OUT"
