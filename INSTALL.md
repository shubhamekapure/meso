# Installing meso

meso has two parts: a local MCP server (budgets, site memory, safety checks, results, monitors) and a skill that drives it. meso browses with its own Chrome (your installed Google Chrome, separate profile), so it works on every plan. Claude in Chrome is optional: it adds your own logins for Facebook groups and X.

Build the artifacts first (needs Node 22+ and `zip`):

```bash
cd <repo> && bash scripts/package.sh
```

This writes `release/meso.mcpb`, `release/meso-skill.zip`, `release/meso-monitor-skill.zip` and `release/meso-plugin.zip`.

Common prerequisites:
- Google Chrome installed (meso drives it itself).
- Optional: the Claude in Chrome extension (needs a paid Claude plan) in your **default Chrome profile**, and connected, for your own logins.
- Node 22 or later for Claude Code (`node --version`). Claude Desktop ships its own Node for extensions.

Verification prompt in every host: **"what city am I in according to meso?"** It should call the `locate` tool and answer with a city. If you set a home city, that is what you get back.

## 1. Claude Code

Quick try (no install):

```bash
claude --chrome --plugin-dir <repo>
```

Permanent install through the local marketplace:

```bash
claude plugin marketplace add <repo>
claude plugin install meso@meso-local
```

Check with `claude plugin validate <repo>` and `/mcp` inside a session (server `meso` should be connected).

Uninstall / reset:
```bash
claude plugin uninstall meso@meso-local
claude plugin marketplace remove meso-local
rm -rf ~/.meso                      # data when run with --plugin-dir
```
When installed as a plugin the data lives in the plugin data dir (`${CLAUDE_PLUGIN_DATA}`, under `~/.claude/plugins/data/`); delete that folder to reset.

## 2. Claude Desktop Cowork

The local MCP server only loads when the Cowork session runs on your computer.

1. In Claude Desktop open Customize > Plugins > Add > Upload plugin.
2. Choose `release/meso-plugin.zip` (about 0.4 MB, 25 files; limits are 200 MB / 5,000 files).
3. Enable the plugin and start a Cowork session on your computer (Claude in Chrome connected is optional).

The plugin carries `.mcp.json`, so the `meso` server starts from the plugin. Data is stored in the plugin data dir, or `~/.meso` if that is not set.

Verify: ask "what city am I in according to meso?".

Uninstall / reset: remove the plugin in Customize > Plugins, then delete `~/.meso` (and the plugin data folder if one exists).

## 3. Claude Desktop normal chat

Normal chat ignores MCP servers bundled in plugins, so install the two pieces separately.

Prerequisite: Settings > Capabilities > "Code execution and file creation" must be on (needed for skills).

1. MCP server: double-click `release/meso.mcpb`, or Settings > Extensions > Advanced > Install Extension, and pick the file. Optionally enter your Home city in the extension settings (blank = detect from IP).
2. Skills: Customize > Skills > Upload, and upload `release/meso-skill.zip`, then `release/meso-monitor-skill.zip`. Each zip root is the skill folder, whose name equals the skill name.
3. Open a new chat, enable the meso extension (and Claude in Chrome, optionally).

Verify: ask "what city am I in according to meso?".

Uninstall / reset: Settings > Extensions > remove meso; Customize > Skills > delete meso and meso-monitor; delete `~/.meso`.

Note: the extension's optional Home city is passed as `MESO_HOME_CITY`. The server reads it as the home city when no profile `home_city` is set; you can also set the city by asking Claude ("set my home city to Pune"), which calls `profile_set`.
