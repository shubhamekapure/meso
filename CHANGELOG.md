# Changelog

All notable changes to this project are documented here. Format based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
- MIT license, contributing guide, code of conduct, security policy, roadmap, architecture and use-case docs.
- GitHub issue and PR templates, CI workflow, Dependabot config.

### Changed
- README rewritten; machine-specific paths replaced with portable ones.

## [0.1.8]

### Fixed
- Background browsing never raises a Chrome window: a locked main profile (`SingletonLock`) is never launched against (temporary profile in standard mode, `profile_locked` in personal mode); temporary profiles are deleted on close.
- `login_window_open` no longer sticks after the user closes the login window (zero or only about:blank pages -> relaunch headless); concurrent launches in different modes are serialised and re-checked.
- Robots refusals and unavailable-browser outcomes (`chrome_not_found`, `profile_locked`, `login_window_open`) no longer consume budget.
- Google limit: google.*/search URLs opened as `page`/`site_query` are rejected (use `browser_search_google`); `source_pack` no longer emits raw Google search URLs. `browser_search_google` is documented as a user-initiated search, exempt from robots.txt.
- Google `gl`/`hl` and the browser language follow the run country and profile language instead of en-IN.
- `url_verify` price matching is a bounded number match (999 no longer matches 1,999 or 59,999).
- `export` validates `run_id` (no path traversal).

### Changed
- `profile_set` and SKILL.md: only set `browser_headful` when the user explicitly asks to watch the browser; `browser_close` documented as the way to finish logging in.
- Skill and fetcher agent consistency: community-site browsing stays in the main session; the fetcher does not retry robots refusals in the browser; SKILL description quoted.
- Docs, plugin description and manifest: meso has its own browser, Claude in Chrome is optional; `MESO_HOME_CITY` is read; `browser_session_status` added to the extension manifest; README no longer claims stock/size verification.

## [0.1.7], [0.1.6], [0.1.5], [0.1.4]

### Added
- Personal browser mode (`browser_mode: personal`), `browser_session_status`, `browser_login_window` session reuse.
- Headless-by-default browsing in both modes (new headless Chrome on the persistent profile).
- Google SERP parsing with `/goto` redirect resolution, `source_pack` country handling and shortcuts, `MESO_HOME_CITY` support.

### Changed
- Packaging, install docs and benchmark notes refreshed across these releases.

## [0.1.3]

### Added
- Node-finding launcher (`mcp/launch.sh`) so Claude Desktop can start the MCP server without the shell PATH.
- README with use cases, install and benchmark results.

## [0.1.2]

### Added
- `source_pack`: Reddit, Facebook and X baked in for social queries, a retail pack for e-commerce, and query shortcuts (`reddit:`, `fb:`, `x:`, `site:` ...).

## [0.1.1]

### Added
- meso's own Chrome browser tier (works on any plan); the skill prefers the user's Chrome via Claude in Chrome when available.
- Head-to-head benchmark harness vs plain Claude, with the `full-1` results (8 queries).
- Skill changes: broader trigger, always locate first, assume-and-proceed when non-interactive, spend the budget by default.

### Fixed
- Browser falls back to a temporary Chrome profile when the main one is in use.

## [0.1.0]

### Added
- Initial release: MCP server (budgets, locate, HTTP fetch, site cards, results, monitors), safety module (scam signals, PII minimization, category check), skills, subagents, ~60 Indian site seeds, 30-query eval suite, and packaging for Claude Code, Cowork and Desktop chat (`MESO_HOME_CITY`).

[Unreleased]: https://github.com/shubhamekapure/meso/compare/v0.1.8...HEAD
[0.1.8]: https://github.com/shubhamekapure/meso/releases/tag/v0.1.8
[0.1.3]: https://github.com/shubhamekapure/meso/releases/tag/v0.1.3
[0.1.2]: https://github.com/shubhamekapure/meso/releases/tag/v0.1.2
[0.1.1]: https://github.com/shubhamekapure/meso/releases/tag/v0.1.1
[0.1.0]: https://github.com/shubhamekapure/meso/releases/tag/v0.1.0
