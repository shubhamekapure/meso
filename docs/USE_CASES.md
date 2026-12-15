# Use cases

Worked examples. meso works anywhere; examples 1-4 are global and 5-14 are India-specific. Outside India, results rely more on Google, Reddit, Facebook, X and generic retailers until site packs for your region are added (see [CONTRIBUTING.md](../CONTRIBUTING.md)). Say `use meso:` if your host does not pick it up automatically. Force a source with shortcuts such as `reddit:`, `fb:`, `x:`, `olx:`, `amazon:`, `flipkart:`, `insta:`, `linkedin:`, `nobroker:` or `site:domain.com`.

| # | Prompt | What meso does |
|---|---|---|
| 1 | `used road bike under $400 in Berlin` | Searches Reddit, Facebook Marketplace, X and Google; reads listings, checks price against budget, flags scam patterns |
| 2 | `tech meetups in London next week` | Searches Meetup, Luma and Google plus Reddit, Facebook events and X; lists dated events with venues and links |
| 3 | `apartment near Shoreditch under £1,800 with a flatmate` | Searches Reddit, Facebook groups, X and Google; extracts rent, area, move-in date, preferences; drafts messages you can send |
| 4 | `best price for Sony WH-1000XM5 in stock` | Retailer search; opens product pages, checks price and stock, strips tracking params, returns exact product links |
| 5 | `winter hoodie with a cartoon print, size M, under ₹1500, with working buy links` | Searches retailers for the category (Myntra, Amazon, Souled Store, Bewakoof...), opens product pages, checks price and size availability, strips tracking params, returns exact product links |
| 6 | `house parties and networking events near me this weekend` | Detects your city, searches District, AllEvents, Luma, Meetup plus Reddit, Facebook events and X; lists dated events with venues and links |
| 7 | `used iPhone 14 under ₹35k near me` | Searches OLX, Cashify, Facebook Marketplace and Reddit; flags scam patterns (advance payment, "army officer" sellers, QR "receive money") |
| 8 | `find Air India voucher that someone is selling` | Searches Reddit, Facebook, X and voucher exchanges; warns about issuer T&Cs and voucher-resale scams |
| 9 | `flatmate: female, veg, ≤ ₹18k, ≤ 30 min from Connaught Place, move in Feb` | Searches Reddit city subs, Facebook flat and flatmate groups, X, NoBroker, MagicBricks; extracts rent, area, move-in date, preferences; drafts messages you can send |
| 10 | `bachelor-friendly flat near Udyog Vihar, Gurgaon, ₹25k` | Same rental pack, ranked by fit and freshness |
| 11 | `fb: x: 1BHK near Udyog Vihar under 25k` | Shortcuts force Facebook and X to the front of the source list; the shortcuts are stripped from the search text |
| 12 | `coworking day pass near HSR Layout under ₹600` | Local services pack (myHQ, Justdial, Google results) with dated prices and distances |
| 13 | `best 1-year FD rate this week` | Prefers current, dated official sources; says clearly when nothing from this week exists |
| 14 | `best laptop under ₹60k, compare 3` | Retailer pack plus review sources; compares three options with current prices and verified links |

Every answer ends with a **coverage report**: what was searched, what was blocked (login wall, CAPTCHA) and what was skipped because of the budget.

To keep watching a search ("tell me when a new 1BHK appears"), ask for a monitor; see the `meso-monitor` skill.
