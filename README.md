# RVP Client Concept Previews

Lean, data-driven static generator for tailored concept website previews for local Hill Country / San Antonio businesses.
Owner: Rampart Vigilance Publishing LLC (Entity 1 only). $0 spend. Real Unsplash/Pexels stock photography only (no AI art).

## Build

```bash
node build.mjs --input <leads.json|leads.csv> --out dist --base-url https://otter1029.github.io/rvp-client-previews
```

Input: a JSON array of leads (or `{ "leads": [...] }`), or a CSV with a header row (e.g. a Google Sheets export).
Recognized keys (case/underscore-insensitive), including the `RVP_NoWebsite_Leads` sheet headers:

| Field | Accepted keys |
|---|---|
| Business name (required) | business_name, Business_Name, businessName, name, Business, company |
| City | city, City, town, Town |
| State | state (default TX) |
| Address | address, Address, street_address, full_address. If absent, a street address literally present in notes / "Detected Platforms / Software Stack" is used; otherwise omitted |
| Phone | phone, Phone, phone_number, telephone |
| Hours | hours, Hours, business_hours, opening_hours (string, array, or object) |
| Industry/category | industry, Industry, category, Category, vertical |
| Vertical override | vertical_group (trades, auto, landscaping, food, retail, health, general) |
| Services | services, Services, verified_services (array or `;`/`|`/`,` separated) |
| Rating | rating, Rating, Public_Reviews_Rating (e.g. `4.3 (550 Google reviews)`) |
| Review count | review_count, Reviews, reviewCount |
| Notes | notes, OSINT_Notes, Detected Platforms / Software Stack |
| Lead id / row | Lead_ID, _row_index, row_index |
| Slug override | slug |

Output: `index.html` (searchable directory), `<slug>/index.html` per business, `robots.txt` (`Disallow: /`), `.nojekyll`, `manifest.json` (row_index, lead_id, business_name, city, vertical, slug, mockup_url, ...).

Rules: a rating line / aggregateRating appears only when BOTH rating and review count exist. No testimonials. Missing address/hours are omitted, never invented. Every page is `noindex, nofollow` and carries the concept-preview banner and the RVP LLC footer.

Photo library: `assets/photo-library.json` (verification log: `assets/photo-verification.txt`).
