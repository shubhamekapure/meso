# Budget playbook

Limits per run: 2 Google searches (page 1), 5 sites, 4 queries/site, depth <= 4, 25 pages/site, 120 pages/run. Total capacity is ~20 site queries; use them where yield is highest. Plan first, write the plan in one short line to the user, then execute. Keep one site slot (or at least its queries) in reserve for a replacement when a site is blocked/login-walled. Searching inside a site: first `site_query`, later loads `page` with the depth. Verification fetches also use pages.

## Allocation by intent family
| Family | Google (2) | Sites (5) | Queries/site | Depth use |
|---|---|---|---|---|
| buy-catalog | 1 discovery (which brand/stores carry it) + 1 optional price cross-check `site:` | 2 big retailers (Myntra, Amazon/Flipkart), 1-2 brand/primary stores, 1 community/reviews | 3-4 on retailers (filters + synonyms), 1-2 elsewhere | 1 results, 2 product page (size), 3 reviews if needed |
| event | 0-1 (discover community/organisers; or `site:` date query) | 2 aggregators (HTTP), 1-2 community, 1 ticketing/organiser | 2-3 aggregators (this-weekend, category), 3-4 community | 1 list, 2 event page, 3 organiser/comments |
| p2p-listing | 1 cross-site `site:` + 1 baseline price | 2 marketplaces, 1 community, 1 baseline (Cashify/retail), 1 spare | 4 on marketplaces (model, price cap, locality, sort new) | 1 list, 2 listing, 3 seller/comments |
| person-match | 1-2 cross-site `site:` with `after:` | 2 Reddit/community, 1-2 rental platforms (NoBroker etc.), 1 FB/X (expect a login wall) | 4 on Reddit (subs, wording, locality, new) | 2 post, 3 comments, 4 crosspost/original |
| place/service | 1 Google local/Maps | 1 directory (Practo/Justdial), 1 official, 1 community, 1-2 | 2-3 | 1 list, 2 profile/official page |
| information | 1-2 Google | 3-5 primary and secondary sources, no community unless asked | 1-2 | 1-2 mostly |
| compare | 0-1 | official spec pages, 1 retailer, 1 review/community | 2 | 2 |

## Worked examples
**A. Cartoon hoodie, size M, <= Rs 1500, deliver to city.**
G1 `cartoon hoodie men site:myntra.com OR site:bewakoof.com ...` or discovery "licensed cartoon hoodie brands India" (skip if site cards cover). Sites: Myntra (4q: "cartoon hoodie men", size M + price filter, "<character> hoodie", sort popularity), Amazon.in (3q), Bewakoof or The Souled Store (3q), Flipkart (2q), Reddit r/IndianFashionAdvice-type (1q "<brand> hoodie quality"). Depth 2 on candidates to confirm size M. G2 reserved for price cross-check/fix. Verify top 8 with `url_verify`.
**B. Networking events and house parties this weekend.**
HTTP tier: allevents.in (this-weekend + networking, 2q), district.in (2q) via `meso-fetcher`. Browser: Reddit city sub (4q: "house party", "meetup", "networking", "this weekend", sort new, depth 3 comments), Meetup or Lu.ma (2q). Facebook/X as the 5th if there's budget (expect login: record). G1 `site:reddit.com ... "house party" after:<this-week>`. Verify dates, cancellations; dedupe across aggregators.
**C. Used iPhone 14 <= Rs 35k near area + Amazon voucher.**
G1 baseline `iphone 14 used price india cashify` (or open Cashify in a site slot). Sites: OLX (4q: model, <=35k, locality, newest), Facebook Marketplace (login: likely skipped), Quikr (2q), Reddit marketplace/gift-card sub for vouchers (3q, depth 3 comments for reputation), Cashify/Amazon Renewed baseline (1-2q). G2 `site:reddit.com "amazon gift card" sell after:...`. Then `scam_signals` + `meso-safety`; legitimate-exchange alternative for vouchers.
**D. Flatmate: female, veg, <= Rs 18k, <= 30 min to office, move-in Feb.**
G1 `site:reddit.com (flatmate OR "room available") <area> after:<30 days>`, G2 `site:facebook.com/groups flatmate <city> female` (snippets only). Sites: Reddit (4q across 2 subs, depth 3 comments), NoBroker or similar rentals (3q with filters: rent, gender, furnishing), Facebook groups (1-2q if logged in, else record wall and tell user which group to join), X (1q), 1 spare. Commute estimates for the shortlist (batched Maps lookups count as pages). Drafts for the top matches.

## When the budget bites
Report what was skipped ("OLX not searched: site limit"), offer a follow-up run focused on that gap. Never exceed or reset limits; `profile_set budget` is the user's call only.
