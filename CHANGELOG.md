# Changelog

All notable changes to this project are documented here. Format based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
- MIT license, contributing guide, code of conduct, security policy, roadmap, architecture and use-case docs.
- GitHub issue and PR templates, CI workflow, Dependabot config.

### Changed
- README rewritten; machine-specific paths replaced with portable ones.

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

[Unreleased]: https://github.com/shubhamekapure/meso/compare/v0.1.3...HEAD
[0.1.3]: https://github.com/shubhamekapure/meso/releases/tag/v0.1.3
[0.1.2]: https://github.com/shubhamekapure/meso/releases/tag/v0.1.2
[0.1.1]: https://github.com/shubhamekapure/meso/releases/tag/v0.1.1
[0.1.0]: https://github.com/shubhamekapure/meso/releases/tag/v0.1.0
