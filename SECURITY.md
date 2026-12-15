# Security policy

## Reporting a vulnerability

Please report privately using [GitHub private vulnerability reporting](https://github.com/shubhamekapure/meso/security/advisories/new) for this repository. Do not open a public issue. Include steps to reproduce, the meso version and host (Claude Code, Desktop, Cowork). We aim to acknowledge reports within a few days.

## Scope

In scope:

- **Prompt injection:** web content (pages, posts, listings) causing meso to follow instructions, exfiltrate data, or take actions (meso treats page content as untrusted data).
- **PII leakage:** personal data (phones, emails, UPI IDs, Aadhaar/PAN-like strings) escaping redaction, or reaching logs, exports or network requests.
- **Budget bypass:** ways to exceed the per-run limits enforced by the server (searches, sites, depth, pages).
- **Browser profile isolation:** meso's Chrome touching the user's default Chrome profile, cookies or credentials, or performing write actions (login, posting, messaging, purchases).
- Path traversal or unsafe writes in exports and the local data directory.

Out of scope: vulnerabilities in third-party sites, Claude itself, or Chrome; scam rules missing a new fraud pattern (open a normal issue or PR instead); social engineering.

## Supported versions

Only the latest release receives fixes while the project is early (0.1.x).
