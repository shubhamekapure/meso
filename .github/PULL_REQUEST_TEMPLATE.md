## What and why

<!-- One or two sentences. Link the issue: Fixes #123 -->

## Type

- [ ] Site card / source pack / city
- [ ] Scam rules (red-team cases added)
- [ ] Bug fix
- [ ] Feature
- [ ] Docs / CI

## Checklist

- [ ] `cd mcp && npm run typecheck && npm test` pass (no network in unit tests)
- [ ] If `mcp/src` or `mcp/seeds` changed: `npm run build` run and `mcp/dist/index.js` committed
- [ ] `CONTRACT.md` updated if a tool signature or budget rule changed
- [ ] `CHANGELOG.md` updated under "Unreleased"
- [ ] No personal data, cookies or machine-specific paths included
