#!/bin/sh
# Start the meso MCP server with a Node >= 22, even when the host app (e.g. Claude Desktop)
# doesn't inherit the shell PATH (nvm/homebrew installs).
DIR="$(cd "$(dirname "$0")" && pwd)"
find_node() {
  for n in "$(command -v node 2>/dev/null)" /opt/homebrew/bin/node /usr/local/bin/node \
           $(ls -d "$HOME"/.nvm/versions/node/*/bin/node 2>/dev/null | sort -V -r) \
           $(ls -d "$HOME"/.volta/bin/node "$HOME"/.local/share/fnm/node-versions/*/installation/bin/node 2>/dev/null); do
    [ -n "$n" ] && [ -x "$n" ] || continue
    major=$("$n" -p 'process.versions.node.split(".")[0]' 2>/dev/null) || continue
    [ "${major:-0}" -ge 22 ] && { echo "$n"; return 0; }
  done
  return 1
}
NODE="$(find_node)" || { echo "meso: Node.js >= 22 not found. Install it from nodejs.org." >&2; exit 1; }
exec "$NODE" "$DIR/dist/index.js" "$@"
