# Sprint 2 Wave 2 RERUN - Varno v1.0.0

Tested dev at df873f0 on the running stack (web :8088, api :8080), 1280x800 and 360x780 (hero also 360x640), Playwright.
No agy audits this round.

**Summary: PASS - 0 P0, 0 P1, 4 new P2 (plus 2 carried P2 partials).**
`npm run e2e`: 11/11 passed.

## Round 1 P1

- P1-1 sort select aligned with grid: PASS. At 1280 select right edge 1230, grid right edge 1230.
- P1-2 priceMin > priceMax: PASS at both widths. From URL (`?priceMin=900&priceMax=100`): zero product requests, inline "The minimum is above the maximum." plus an empty state "Check the price range", no Retry. Typing min 900 then max 100: no request after the invalid state, inline alert shown.
- P1-3 admin table scroll regions: PASS at 360 on summary, products, orders, reviews. Each wrapper has tabindex 0, role region, aria-label; reached by Tab (5 to 10 tabs), 2px solid outline, ArrowRight scrolls it (scrollLeft 200).
- P1-4 review form focus: PASS. Open -> focus on the rating radio ("1 star"). Cancel -> focus back on the trigger button. Empty submit -> focus on rating (first invalid). Body error -> focus on the textarea. Post -> focus on the new review item, which is first in the list.

## Round 1 P2

- P2-9 reveal on first paint: PASS. Sampled per frame on /search at 1280 and 360: opacity 0 to 1 with y 16 to 0 and a stagger over about 550 ms. With reduced motion emulated: opacity only (transform none).
- P2-5 rating on cards: PASS. Both products with ratingCount > 0 (Harbor 39 4.8 (4), Foundry 40 3.2 (6)) show a star, value and count plus an aria-label; others show none.
- P2-2 long query: PASS. 100-char query wraps inside the viewport at 360, no clip, no horizontal scroll (the H1 is about 396 px tall, ugly but contained).
- P2-3 "abc" in price: PASS. Inline "Enter a price in dollars, for example 120."
- P2-4 failed refetch: PASS. With a forced 500 the error shows within 0.5 s, no faded stale grid, facets kept.
- P2-6 variant error label: PASS. "Variant 5, SKU: This SKU is used twice in this product."
- P2-7: PASS. Single `.adm-legend` rule set, admin breadcrumb link 44 px, wordmark link 44 px at 360.
- P2-8 /register and /signin links at 360 signed out: PASS (Sign in 44x44, Create an account 113x44).
- P2-10 hero CTA at 360x640: PASS (CTA bottom 610 of 640 at scroll 0).
- P2-11 breadcrumb separator: PASS (separator box 88-110 inside the 77-121 link row, centered).
- P2-12 collection row failure: PASS (alert "Couldn't load this row." with Retry). Filter rail at 1280 now scrolls (overflow auto, visible scrollbar), last row reachable.
- P2-13 malformed If-Match: PASS. `abc` gives 400 validation_failed field If-Match; missing gives 400; a well-formed stale `W/"999999"` gives 409 concurrent_edit.
- P2-15: PASS. The `/` key does not open search over an open Filters dialog (still one dialog); the flight animation uses x/y transforms.
- P2-16: PARTIAL. Duplicate-id and placeholder colour fixed. Still open: Pay is disabled with no reason until 12 digits are typed (CheckoutPage.tsx:127). The review average heading is gone, but see new P2-b.
- P2-17: PASS (failed "Show more" shows "Couldn't load more." with a Retry button).
- 403 admin page main landmark: PASS (one `main`, h1 "This area is for store staff").
- Admin editor Back (breadcrumb "Products") while dirty: PASS. Dialog "Leave without saving?" with Keep editing (focused) and Discard changes, 44 px buttons; browser beforeunload also fires on reload.

## Regression smoke

- Buy loop at 360 (customer, 3 items): checkout form, decline 4000000000000002 shows the inline error, 4242424242424242 pays, confirmation VR-100017 with "United States", order detail, order list. PASS.
- Buy loop at 1280 (search "strap" -> product -> add -> cart -> checkout -> decline -> pay -> confirmation -> /orders/VR-100018). PASS.
- Search with filters, back/forward: covered by e2e (search.spec 11/11 green).
- Buyer review at 360 on Foundry 40: rating by click, title error, body error, post; review is first, focus lands on it. PASS.
- Admin: order VR-100017 paid -> packed -> shipped -> delivered, no further moves shown; product edit saved (tagline persisted after reload). PASS.
- Console: zero errors on every visited route at both widths signed out (/, /search, /c/watches, /p/harbor-39, /cart, /signin, /register, /checkout, a 404 route), with the exceptions below. The 402 on the decline is the browser logging the intentional decline.

## early.js

No CSP violation, no console error and no failed fetch on `/`, `/search` and a product page; no "preload not used" warning. On a 404 product slug the console shows two 404 errors (early.js fetch plus the app fetch), see P2-a.

## P0

None.

## P1

None.

## New P2

- P2-a FE - `frontend/public/early.js:14` - a 404 product slug (`/p/no-such-slug`) fires two identical `GET /api/v1/products/no-such-slug` requests (the head script and the app) and logs two console 404 errors (previously one). Repro: open `/p/no-such-slug` at either width. Expected: one request or the app reusing the early response; at least no second console error. Fix idea: ignore non-OK in early.js silently is already done, so share the promise via `window.__early` that the query's queryFn consumes.
- P2-b FE - `frontend/src/components/reviews/Reviews.tsx:160` - review titles are `<h4>` directly under `<h2>Reviews</h2>` (skips h3). Expected h3.
- P2-c FE - admin `ProductEditor` - "Kind" is a free-text input (value "watch"); typing any text saves a 400 with "Kind: This field must be watch, strap, case or leather" and an odd "3D model, Type: This field must equal kind." Expected a select limited to the four kinds. Repro: `/admin/products/<id>`, type text in Kind, Save.
- P2-d FE - `THREE.Clock: This module has been deprecated` console warning on `/` and every product page (Scene chunk). Expected zero warnings; use THREE.Timer or pin the drei/three versions.

## Carried P2 (unchanged, not part of this brief)

- P2-16 Pay disabled with no reason (CheckoutPage.tsx:127).
- Search filter chip for price shows "$9 to $1" for the invalid test URL, which is correct math but reads oddly; the min/max placeholders show "$ 1380" without a thousands separator while product prices show "$1,380".
