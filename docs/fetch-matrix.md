# Fetch matrix: plain HTTP (no browser, no login), tested 2026-12-15

Method: one GET per URL, 2 s pacing, desktop Chrome UA, `curl -sL --max-time 20`, no cookies.
Caveat: `000` = no response (timeout, DNS, TLS or a network/sandbox restriction). The exit code wasn't recorded, so these are **unverified**. Re-test from the scout-mcp `http_fetch` tool in P0/S5 before trusting them.

| Site | Status | Structured data | Tier |
|---|---|---|---|
| district.in/events | 200 | JSON-LD Event ×12 (offers, availability, rating), canonical | **HTTP-OK** |
| allevents.in/<city>/this-weekend | 200 | JSON-LD Event ×15, canonical | **HTTP-OK** |
| myntra.com/hoodies | 200 | JSON-LD ItemList only (no Product/offers) | HTTP-partial (list only, use browser for product/size) |
| google.com/search gl=in | 200 | none (HTML) | HTTP-partial, high block risk at volume, prefer browser |
| amazon.in search | 200 (1.3 KB) | none, bot page | browser |
| bewakoof.com | 403 | n/a | browser |
| reddit search.json | 403 | n/a | **browser** (or approved OAuth API) |
| reddit .rss | 429 | n/a | browser (per-IP throttling) |
| thesouledstore, redwolf, flipkart, ajio, lu.ma, meetup, olx, nobroker, highape | 000 | n/a | browser (unverified) |

## Plan implications
1. The **browser tier is the default for retail, Reddit and marketplaces**, not a fallback. Budget for it.
2. Event aggregators with JSON-LD (District, AllEvents) are cheap HTTP wins. Seed them as tier-2 site cards.
3. Reddit unauthenticated JSON/RSS is **not reliable** from this IP. Use the browser, or apply for Reddit API access later.
4. Re-test the `000` sites with exit codes and a longer timeout in S5.

## Update (orchestrator, same day)
The orchestrator's own shell also gets `000` for ipinfo.io, which points to the **Claude Code sandbox restricting outbound network**. So the `000` rows are probably sandbox artifacts, not site blocks. The 200/403/429 rows are real site responses. Re-test the `000` sites from the user's normal Claude session during live validation.
