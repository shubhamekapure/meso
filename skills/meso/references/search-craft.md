# Search craft

Google URLs (browser tier; each SERP load = one of the 2 searches; first page only; never add `start=`):
`https://www.google.com/search?q=<urlencoded>&gl=in&hl=en-IN&num=20&pws=0`
(`num` may be ignored: still treat as page 1.) Call `budget_check({kind:"google_search", url})` first. If a consent/CAPTCHA page appears, stop: do not solve it.

## Operators
- `site:reddit.com/r/bangalore flatmate` : scope to a site or subreddit. `site:` queries reach several sites in one search (cheap on site slots).
- `"exact phrase"`, `-term`, `OR`, `intitle:`, `inurl:`.
- `after:2026-11-15` (YYYY-MM-DD): recency; compute from today's date (use ~2-4 weeks for listings/posts, the weekend dates for events).
- Combine: `site:reddit.com (flatmate OR "room available") Koramangala after:2026-11-20 -"looking for a job"`.
- Cross-site community: `(site:reddit.com OR site:x.com OR site:facebook.com/groups) "house party" Bangalore after:...` (Facebook/X snippets are thin; open Reddit hits, report FB/X as snippets only).
- Add the city/area string and Indian vocabulary: PG, flatmate, 1RK, "sharing", "Rs"/"₹"/"k", "DM me".
- Discovery query for sources (use a search only if the site cards don't cover it): `best sites to buy <thing> in <city>` or `<thing> <city> reddit`.
- Local info: Google's local pack/Knowledge panel often answers hours/rating in the SERP itself: read it before opening more.

## Choosing the 2 searches
1. Discovery/breadth: cross-site `site:` or "<thing> <city>" (finds the right group/sub/brand).
2. Refinement or recency using what search 1 revealed, or a fallback for a source whose site card is missing. Skip one if site cards suffice.

## In-site search URL patterns (verify against the site card's `search_url_template`; they change)
- Reddit: `https://www.reddit.com/search/?q=<q>&sort=new&t=month` ; in a sub: `https://www.reddit.com/r/<sub>/search/?q=<q>&restrict_sr=1&sort=new&t=month`. Old UI is lighter: `https://old.reddit.com/r/<sub>/search?q=<q>&restrict_sr=on&sort=new&t=month`.
- X: `https://x.com/search?q=<q>%20near%3A<city>&f=live` (login usually required; if a wall appears, stop and tell the user). Operators: `since:2026-12-01`, `min_faves:3`, `lang:en`.
- Facebook: `https://www.facebook.com/search/posts/?q=<q>`; groups `https://www.facebook.com/groups/<id>/search/?q=<q>`; Marketplace `https://www.facebook.com/marketplace/<city>/search?query=<q>&exact=false`. Login wall is the norm: do not log in; report coverage gap.
- OLX India: `https://www.olx.in/<city>_g<id>/q-<query-with-dashes>?sorting=desc-creation` (easier: `https://www.olx.in/items/q-<query>` then filter by location in page; rely on the site card).
- NoBroker: `https://www.nobroker.in/property/rent/<city>/<locality>?searchParam=...` (use the page's own filters; read the card).
- Myntra: `https://www.myntra.com/<slug-with-dashes>?rawQuery=<q>&sort=price_asc|new` e.g. `/cartoon-hoodie-men`.
- Amazon.in: `https://www.amazon.in/s?k=<q>&rh=p_36%3A-150000&s=review-rank` (price filter in paise via `p_36`; sort `price-asc-rank`, `review-rank`, `date-desc-rank`). Product pages normalize to `/dp/<ASIN>`.
- Flipkart: `https://www.flipkart.com/search?q=<q>&sort=price_asc`.
- District / AllEvents (HTTP tier): `https://allevents.in/<city>/this-weekend`, `https://www.district.in/events`. JSON-LD Event.
- Meetup / Lu.ma / Insider / Highape: use their city pages from the site card.

## Making the 4 queries per site count
1. Broad canonical term (what a typical poster/seller would write).
2. Tightened with the hardest constraint (size, locality, price ceiling, date).
3. Synonym/vernacular variant (e.g. "PG" vs "paying guest", "sweatshirt", "hoodie", character name + "hoodie").
4. Recency/sort or sub-community variant (sort=new, adjacent locality, second subreddit).
Prefer site filters (price, size, sort) over extra queries: filters are free inside one query. Stop early when saturated (new queries return the same items).

## Depth efficiently (max 4)
- Depth 1: results page; read titles/snippets/prices from it. Don't open everything.
- Depth 2: open only the top candidates (item page, post). Product: confirm variant/stock here. Prefer pages whose JSON-LD or embedded data holds the facts.
- Depth 3: Reddit post -> comments (the answers, "taken", "is this legit", price corrections). Listing -> seller profile or "more from seller" only if needed for scam screening.
- Depth 4: one more hop only if essential (e.g. organiser's own event page from an aggregator listing, the original post a crosspost points to).
Read the whole page text once, extract everything, avoid re-opening. Collapse: if a result page already shows the facts (price, date), skip depth 2 for it.

## Reddit specifics
Pick subs from the city (r/bangalore, r/mumbai, r/pune, r/delhi, r/hyderabad, r/chennai...) plus topical (r/IndianGaming, r/IndiaInvestments etc. as relevant). Sort new, month. A post at depth 2, its comments at depth 3 (read top comments for corrections). Reddit posts older than the user's window are stale.
