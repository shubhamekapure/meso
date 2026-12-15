#!/usr/bin/env bash
# Build mcp and produce release/meso.mcpb, meso-skill.zip, meso-monitor-skill.zip, meso-plugin.zip
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
REL="$ROOT/release"
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
rm -rf "$REL"; mkdir -p "$REL"

npm --prefix mcp run build

# 1. Desktop Extension
MB="$STAGE/mcpb"
mkdir -p "$MB/server/dist" "$MB/server/seeds"
cp packaging/mcpb/manifest.json "$MB/"
cp mcp/dist/index.js "$MB/server/dist/"
cp mcp/seeds/site-cards.json "$MB/server/seeds/"
npx -y @anthropic-ai/mcpb pack "$MB" "$REL/meso.mcpb"

# 2. Skill zips (root folder = skill name)
mkdir -p "$STAGE/skills"
cp -R skills/meso skills/meso-monitor "$STAGE/skills/"
(cd "$STAGE/skills" && zip -qr -X "$REL/meso-skill.zip" meso -x '*.DS_Store' \
  && zip -qr -X "$REL/meso-monitor-skill.zip" meso-monitor -x '*.DS_Store')

# 3. Plugin zip for Cowork
PL="$STAGE/plugin"
mkdir -p "$PL/mcp/dist" "$PL/mcp/seeds"
cp -R .claude-plugin .mcp.json skills agents "$PL/"
cp mcp/dist/index.js "$PL/mcp/dist/"
cp mcp/launch.sh "$PL/mcp/"
cp mcp/seeds/site-cards.json "$PL/mcp/seeds/"
(cd "$PL" && zip -qr -X "$REL/meso-plugin.zip" . -x '*.DS_Store')
N=$(unzip -Z1 "$REL/meso-plugin.zip" | wc -l | tr -d ' ')
echo "plugin zip entries: $N"
[ "$N" -lt 5000 ] || { echo "too many files"; exit 1; }
! unzip -Z1 "$REL/meso-plugin.zip" | grep -q '^bin/' || { echo "top-level bin/ present"; exit 1; }
ls -lh "$REL"
