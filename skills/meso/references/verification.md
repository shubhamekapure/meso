# Verification rules per entity type

General: `url_normalize` every link first (strips trackers, keeps identity params, Amazon -> `/dp/<ASIN>`). Then `url_verify({ run_id, url, expect: { title_contains, price, currency } })`. Check `status` 200, `final_url` not a redirect to home/search/404/"currently unavailable", `matches`. Re-check the top items right before presenting and show "checked <time>". Fail -> drop or demote with a flag. If a check can't run (blocked), say "unverified" and do not present as verified. The budget limits how many you can verify: verify the shortlist, not everything.

## Product link
- Opens that exact product (title/brand/model match), not a category or search page.
- Price on page matches the extracted price within Rs 1 (note if a coupon/bank offer produces the lower price; show base price).
- Variant: the requested size/colour is selectable and not "out of stock/notify me". In the browser, open the item page (depth 2) and read the size selector text; disabled/strikethrough sizes = out of stock. JSON-LD `availability` is per-offer and often ignores size: confirm on the page.
- Seller: for marketplaces, note the seller; flag unknown sellers on suspiciously low prices. Deliverability to the user's pincode if the site shows it.
- Licensed merchandise: prefer official brand stores; flag "inspired by"/"unofficial".
- Identity params to keep: Flipkart `pid`, Shopify `variant`; strip the rest.

## Event
- Start date/time within the requested window (convert to IST, weekends = Sat/Sun). Parse JSON-LD `startDate`.
- Not cancelled/postponed: `eventStatus` (EventCancelled, EventPostponed), "sold out" noted, page text "cancelled".
- Link goes to the organiser/ticket page, not only an aggregator; aggregator is the fallback.
- Location in the city/radius. Recurrence: pick the next occurrence in the window.
- Community-sourced (house parties): date from the post; mark "unconfirmed, ask host", never RSVP.

## Listing freshness (p2p, rentals, flatmates)
- Posted/updated date: prefer < 14 days for goods, < 30 for rentals. Older -> flag `stale`.
- Check the comments or page for "sold", "rented", "taken", "no longer available", "closed".
- Price vs baseline: compare against a new-price page or used-price reference seen in this run; flag deviations (>25-30% below fair price is a scam signal).
- Image/location consistent with the claimed locality. Same text reposted often -> flag `repost`.

## Rent and commute estimate
- Locality of the flat vs the user's `office_location` (`profile_get`) or stated office. Estimate peak-hour commute honestly: use a Google Maps results page or the transport knowledge you have, and label it "estimate, peak hour, verify". Don't claim precision. One Maps lookup is a navigation that must pass `budget_check`; batch by locality and reuse results.
- Rent: compare with the locality median seen in the run; show deposit and any brokerage.
- Check each stated hard criterion (gender pref, veg, move-in) against the post text and quote the evidence.

## Place/service
Hours/open on the requested day (official page beats aggregator), rating with review_count (>= 20 reviews to trust), recency of reviews, still operating, phone/appointment route given as the official link, not a scraped number.

## Information
Every figure has source, as-of date and primary-source link where possible; reconcile conflicts; state confidence.
