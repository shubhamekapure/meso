# Intent families and answer schemas

Pick the family, then extend the schema for the query. `H` = hard constraint (filter), `S` = soft (rank). Every row also carries `source_url`, `source_domain`, `evidence`, `fetched_at`, `verified`, `flags`. Mixed queries (e.g. "used iPhone or voucher") run as one run with a combined schema; do not exceed the budget just because there are two intents.

## 1. buy-catalog (new products, correct buy link)
Fields: product_name, brand, variant (size/colour) H, price_inr H(budget), mrp, discount_pct, in_stock_for_variant H, seller/fulfilled_by, rating, review_count, delivery_eta_to_pincode, return_policy, buy_url (normalized, exact product/variant), image_hint, licensed (for character merch) S.
Verify: link opens that product, price matches, requested variant in stock (`verification.md`).

**Example A: cartoon hoodie, size M, under Rs 1500, deliver to <city>**
Schema: title, character/print, licence (official or not) S, size_M_in_stock H, price H, rating S, delivery_eta, buy_url, store.
Sources: Myntra (in-site search), Amazon.in, one merch brand (Bewakoof, The Souled Store, Redwolf, Wildcraft-type brand store), community check (Reddit "is X legit / quality") optional. Google `site:` to find which brand stores carry the character.

## 2. event (happenings)
Fields: name, start_datetime H(window), end, venue, area/city H, distance_km, price/free, organiser, event_url (organiser or ticket page), status (scheduled/cancelled/sold out), category/vibe S, source_type (aggregator/community/organiser).
**Example B: networking events and house parties this weekend**
Sources: District + AllEvents (HTTP tier, JSON-LD Event), one community source (Reddit city sub, X, Facebook events/groups) for house parties, one ticketing/organiser (Insider, Meetup, Lu.ma, Highape). House parties are mostly community-sourced; expect login walls on Facebook: report it. Verify date in window and `eventStatus`. Dedupe across aggregators (same event, different pages).

## 3. p2p-listing (used goods, vouchers, peer-to-peer)
Fields: item, model/variant H, condition, age/purchase_date, price H, baseline_price (new or fair used), price_vs_baseline, locality/city H, seller_type (individual/shop), posted_at (freshness), listing_url, platform, warranty/bill, scam_level, flags.
**Example C: used iPhone 14 under Rs 35k near <area>; Amazon gift voucher at a discount**
Goods sources: OLX, Facebook Marketplace (login likely), Quikr, Reddit r/<city> or r/IndianGaming-style marketplace subs, Cashify/Renewed for baseline price. Vouchers: Reddit (r/IndianGiftCardExchange-type subs), Telegram links are off-limits to open; use official exchange (e.g. Amazon Pay/Gyftr/Zeke) as the legitimate alternative. Always: baseline price, listing age (<14 days), scam screen, voucher T&C warning (issuer often forbids resale; discount >15-20% is a red flag).

## 4. person-match (flatmates, roommates, co-founders, partners for an activity)
Fields: poster_handle (public handle only), post_url, posted_at, role (seeking room / offering room / seeking flatmate), rent_inr H, deposit, locality, commute_mins_to_office H, gender_pref H, food_pref H (veg), move_in H, furnished, occupancy, owner_or_broker, contact_route (platform DM only, never the number), criteria_match_notes.
**Example D: flatmate, female, veg, <= Rs 18k, <= 30 min to <office>, move-in Feb**
Sources: Reddit (city subs, flatmate subs), Facebook groups (login likely: stop and tell user which group to join), NoBroker / NestAway / Roomies-style or OLX rentals, X search. Verify freshness (post age <30 days, no "taken" comments), estimate commute (`verification.md`), screen for broker spam and advance-fee scams. Never show phone numbers; produce a drafted DM.

## 5. place/service (local services, doctors, tutors, coworking, repairers)
Fields: name, category, area, distance_km H, rating, review_count, price/fee H, hours/open_on_day H (e.g. Sunday), appointment_route, official_url, maps_url, languages, credential (registration no.), recent_review_themes S.
Sources: Google Maps/Search local pack (counts as a Google search), Practo/Justdial/UrbanCompany/Sulekha, community recommendation (Reddit), official site/registry (NMC for doctors). Verify hours and that the listing is still operating (recent reviews). Never book.

## 6. information / research
Fields: claim/answer, figure, as_of_date H, source_name, source_url, source_type (primary/secondary), conflicts, confidence.
Examples: best FD rates this week (bank sites + one aggregator like BankBazaar + RBI), a paper on ScienceDirect (use the publisher/Google Scholar; paywalled full text isn't read: use abstract, say so). Prefer primary sources; show date of each figure; note disagreements.

## 7. compare/decide
Fields per option: name, price, key specs relevant to the user's criteria, pros, cons, source_url; plus a recommendation row with criteria weights. Sources: official spec pages + one retailer for price + community/reviews (Reddit, YouTube transcript not needed). Output: short comparison table, then a clear pick and why.

## 8. travel/deals (flights, stays)
Fields: route/date, carrier, price_inr, stops, duration, baggage, deal_url, fetched_at. Prices are volatile: always show checked-at time; never proceed to checkout.

## 9. other
Choose the closest family, define fields from the user's words, state the schema to the user in one line, proceed.
