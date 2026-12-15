# Use cases

Worked examples. Say `use meso:` if your host does not pick it up automatically. Force a source with shortcuts such as `reddit:`, `fb:`, `x:`, `olx:`, `amazon:`, `flipkart:`, `insta:`, `linkedin:`, `nobroker:` or `site:domain.com`.

| # | Prompt | What meso does |
|---|---|---|
| 1 | `winter hoodie with a cartoon print, size M, under ₹1500, with working buy links` | Searches retailers for the category (Myntra, Amazon, Souled Store, Bewakoof...), opens product pages, checks price and size availability, strips tracking params, returns exact product links |
| 2 | `house parties and networking events near me this weekend` | Detects your city, searches District, AllEvents, Luma, Meetup plus Reddit, Facebook events and X; lists dated events with venues and links |
| 3 | `used iPhone 14 under ₹35k near me` | Searches OLX, Cashify, Facebook Marketplace and Reddit; flags scam patterns (advance payment, "army officer" sellers, QR "receive money") |
| 4 | `find Air India voucher that someone is selling` | Searches Reddit, Facebook, X and voucher exchanges; warns about issuer T&Cs and voucher-resale scams |
| 5 | `flatmate: female, veg, ≤ ₹18k, ≤ 30 min from Connaught Place, move in Feb` | Searches Reddit city subs, Facebook flat and flatmate groups, X, NoBroker, MagicBricks; extracts rent, area, move-in date, preferences; drafts messages you can send |
| 6 | `bachelor-friendly flat near Udyog Vihar, Gurgaon, ₹25k` | Same rental pack, ranked by fit and freshness |
| 7 | `fb: x: 1BHK near Udyog Vihar under 25k` | Shortcuts force Facebook and X to the front of the source list; the shortcuts are stripped from the search text |
| 8 | `coworking day pass near HSR Layout under ₹600` | Local services pack (myHQ, Justdial, Google results) with dated prices and distances |
| 9 | `best 1-year FD rate this week` | Prefers current, dated official sources; says clearly when nothing from this week exists |
| 10 | `best laptop under ₹60k, compare 3` | Retailer pack plus review sources; compares three options with current prices and verified links |

Every answer ends with a **coverage report**: what was searched, what was blocked (login wall, CAPTCHA) and what was skipped because of the budget.

To keep watching a search ("tell me when a new 1BHK appears"), ask for a monitor; see the `meso-monitor` skill.
