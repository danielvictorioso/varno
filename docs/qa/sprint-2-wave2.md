# Sprint 2 Wave 2 QA - Varno v1.0.0

Tested dev at f1c0ddd (diff base 134edf4), fresh DB (`docker compose down -v` then `up -d --build`), at 1280x800 and 360x780.

**Summary: FAIL - 0 P0, 4 P1, 17 P2.**

e2e (`npm run e2e`, 11 specs against :8088): 11 passed.
Audits: sec (studio-audit) first run with gemini-4-neon-high FAILED (no output), rerun on the default model returned NONE (0 findings).
ux (studio-ux-review) returned 8 P1 and 11 P2; 11 confirmed by me, 4 dropped as false positives (listed at the end).

## Attack plan results

1. UF-06 search - FAIL (P1-2, P2-1, P2-2, P2-3, P2-4). `q` with quotes, `%`, `'; drop`, unicode, `<img>` all return 200 and render as text.
   q of 101 chars is a 400 from the API (`validation_failed`, field `q`) and the UI echoes it without crashing.
   Every sort and every filter combo works; cursor paging with limit 4 over 27 products for 5 sorts, with and without `q`, gave 0 duplicates and the right total.
   Reload and shared URL restore the same state.
   Filter and sort changes use history `replace` (Listing.tsx:96), so Back skips them (see P2-1).
   priceMin > priceMax from the URL shows a raw 400 (P1-2).
2. UF-07 reviews - PASS with P1-4, P2-5. Anonymous sees the sign-in link and returns to the product; non-buyer sees the buyers-only copy and a direct POST returns 403 `not_verified_buyer`.
   Buyer (decline 4000000000000002, then 4242424242424242) posts with the keyboard rating, the review is first in the list, average and distribution update (3 reviews gave 3.2, matches).
   A second review is refused in the UI and by a direct POST (409 `review_exists`); 3 parallel POSTs gave 1x 201 and 2x 409; double-click sends one POST.
   Title of 2 chars and body of 19 chars are blocked inline.
   Product cards in search do not show a rating at all (P2-5).
3. UF-08 admin - PASS with P2-6, P2-7. Anonymous `/admin` goes to `/signin?next=%2Fadmin` and returns to `/admin`; customer sees the staff-only page and every `/api/v1/admin/*` gives 403.
   Summary numbers match orders (8 paid-or-later orders = 733000 cents = API sum; ordersByStatus matches the order list).
   Product create (2 variants), edit, duplicate SKU error lands on `variants[0].sku`, two-tab concurrent edit opens the dialog and keeps the form, stock below reserved is refused (400), transitions paid > fulfilled > shipped > delivered work, invalid ones are not offered, direct POST gives 409, cancelling a paid order restocks (10 to 11 and 15 to 16 available), hide removes the review and aggregates (6 reviews 3.17 to 5 reviews 3.0), publish restores.
4. Sprint 1 regression - PASS. Full loop on the fresh DB at both widths: browse, add, register, checkout, decline then success, confirmation (country name "United States"), orders.
5. 360 mobile - PASS with P2-8. Filter sheet traps focus (30 Tabs stay inside), Escape closes and returns focus to the Filters button, "Show 6 results" matches the 6 cards, header search sheet works, inputs are 16px, admin tables scroll inside their container, no page horizontal scroll on any route, tap targets >= 44px on all storefront routes.
6. Home hero - PASS with P2-9. Pin plus scrub works both ways, stage does not shift after settling, reduced motion, WebGL off and Save-Data (`navigator.connection.saveData`) all show the assembled still with no canvas and no pin spacer.
7. Slow and aborted requests - FAIL (P2-4). Reviews 500 shows ProblemDetail title, detail and Retry, retry recovers, skeleton while slow. Optimistic review with a forced 500: shows the item, rolls back, keeps the form and surfaces the error; resubmit works.
   Search with a failed refetch shows a faded stale grid for about 3 s before the error; the error state drops the facets.
8. FE-2.6 carry-over - PASS. Leather roll, bracelet and NATO renders look right; grid with 1 and 3 results is left-aligned and not stretched; offline add-to-cart shows "Check your connection and try again."; checkout keyboard at 360 works; confirmation shows "United States"; live 3D holds 60 fps with 5 to 21 draw calls per frame (< 150) on product pages (hardware GL).
9. Pixel pass - FAIL (P1-1, P2-10, P2-11, P2-12). A 120-char product name with HTML gives no overflow at either width; the H1 is clamped to 2 lines at 360.
10. Contract - PASS (P2-13). Products `total` and `facets`, reviews `summary.distribution` keys 1-5 and `viewer`, admin summary, lists, ETag all match section 6.3; every error is problem+json with a 6.2 code.
11. Headers, CORS, CSRF, rate limits - PASS. CSP has no `unsafe-eval` and allows Stripe, frame-ancestors none, nosniff and Referrer-Policy on :8088 and :8080 and on static assets; foreign Origin gets no `Access-Control-Allow-Origin`; every admin mutation without `X-Requested-With` gives 403 `csrf_failed`; auth 429 on the 11th request, cart 429 on the 31st, both with `Retry-After: 60` and problem+json.
12. Stored XSS - PASS. `<img src=x onerror=alert(1)>` and `<script>` in review title and body, product name, tagline and description render as text on the product page, search cards, admin tables and the editor; no dialog fired.
13. IDOR and concurrency - PASS (P2-13). Customer gets 403 and anonymous 401 on all admin routes; missing `If-Match` gives 400; stale gives 409 `concurrent_edit`.
14. Audits - done (see summary).
15. Budgets - see P2-14. Entry chunk 156 KB gzip (< 180), 3D chunk Scene 245 KB gzip (<= 250), AdminApp 16 KB and lazy; zero console errors on every route at both widths. CLS 0.0004 to 0.04 on `/`, `/search`, product page (< 0.1).
    Lighthouse is not installed here, so LCP was measured with a throttled run (1.6 Mbps, 150 ms, 4x CPU) and not with Lighthouse.

Motion audit (7.3, FE-2.5 open half): press 100 ms ease-out scale 0.98 confirmed; micro 180 ms on buttons, chips and inputs; panel spring 380/36 on overlays and swatch marker; route 320 ms rise and 120 ms fade exit; sweep 900 ms linear infinite; card lift 2px on `.card__media`; reduced motion is covered by the global block in base.css:112 plus `MotionConfig reducedMotion="user"`. Findings: P2-9 (reveal), P2-15.

## P0

None.

## P1

- P1-1 FE - `frontend/src/styles/listing.css:215-240` - At exactly 1280 the Sort select overhangs the content gutter: select right edge is x=1274, the grid ends at x=1240 (34 px past the margin, grid column of the head is 934 px wide for an "All products" title). Expected: right edge aligned to 1240. Repro: `/search` at 1280x800.
- P1-2 FE - `frontend/src/routes/search/Listing.tsx:160` and `components/search/FilterControls.tsx:104` - Opening `/search?priceMin=900&priceMax=100` (or typing min above max then reloading) fires a 400 and shows "The request is not valid / The query is not valid." with a Retry that cannot succeed, the facets vanish, and there is a console 400. Expected: a friendly range message in the filter (icon plus danger text, danger border), no request while the range is invalid.
- P1-3 FE - `frontend/src/styles/admin.css:399` and the four `adm-table-wrap` uses (SummaryPage.tsx:32, ProductsPage.tsx:101, OrdersPage.tsx:90, ReviewsPage.tsx:91) - At 360 the tables scroll horizontally (560 to 620 px in 326 px) but the wrapper is not focusable and has no role or label, so a keyboard user cannot scroll to the Items, Total or Status columns. Expected: `tabindex="0"`, `role="region"`, `aria-label`, visible focus ring.
- P1-4 FE - `frontend/src/components/reviews/Reviews.tsx:182` and `:219` - "Write a review" unmounts when the form opens and the form takes no focus; after open, `document.activeElement` is `BODY`. Submit and cancel also drop focus to body. Expected: focus moves to the first field on open, back to the trigger on cancel, to the first error or the posted review on submit.

## P2

- P2-1 FE - `Listing.tsx:96-99` - filter and sort changes `replace` history, so Back after a filter returns to the page before the search. The plan expects back and forward to restore the exact state; leaving to a product and pressing Back does restore it. Decide and log it in DECISIONS.md or push entries.
- P2-2 FE - `Listing.tsx` empty state - a 100-character unbroken query makes the H1 seven lines tall at 360 and the "Nothing matched" heading is clipped at the right edge. Expected: `overflow-wrap:anywhere` or truncate the echo.
- P2-3 FE - `FilterControls.tsx:104` - non-numeric price input ("abc") is silently dropped with no message.
- P2-4 FE - `Listing.tsx:152-165` - a failed refetch after a filter change shows a 50 percent faded stale grid for about 3 s (react-query retries) with no feedback, then the error replaces the grid and the facets disappear. Spec 7.6: facets keep last values.
- P2-5 FE - `components/product/ProductCard.tsx` - cards in search, category and home show no rating although `ratingAvg` and `ratingCount` are in the payload and "Top rated" is a sort option; users cannot see why order changed.
- P2-6 FE - `routes/admin/ProductEditor.tsx` - the form summary prints the raw field path ("variants[0].sku This field is already used by another variant."). Expected: "Variant 1, SKU".
- P2-7 FE - `styles/admin.css:310` and `:673` - `.adm-legend` is defined twice; the later fieldset rule overrides the status legend (gap, margin, weight). Rename the editor one. Also admin wordmark link is 31 px tall and the breadcrumb links 22 px at 360.
- P2-8 FE - `/register` at 360: the "Sign in" link is 42 px wide (< 44).
- P2-9 FE - `components/product/ProductCard.tsx:8-14` - the Reveal class (opacity 0 and y 16, stagger 40 ms) never plays: sampled every frame on `/search` and `/c/watches`, all cards are `opacity:1; transform:none` on their first frame. Cause not found.
- P2-10 FE - `components/home/HeroStage.tsx:51`, `three/HeroCanvas.tsx:107` - at 360x640 the pinned hero keeps the "Shop watches" CTA below the fold (bottom 662 of 640) until about 800 px of scroll. HeroStage also stays on a skeleton if `useProduct` fails.
- P2-11 FE - breadcrumb on the product page - the "/" separator sits about 12 px above the text baseline at 1280 and 360.
- P2-12 FE - `components/home/Collections.tsx:35` - a failed collection row returns `null`, so the section vanishes with no error or Retry (spec 7.6). Search filter rail at 1280 clips the last material row at load (rail max-height 696 px with no scroll cue).
- P2-13 BE - `Store.Api` admin PUT - a non-numeric `If-Match` ("abc") returns 409 `concurrent_edit`; expected 400 `validation_failed`. Also, once a reviewer's review is hidden `viewer.reason` is `review_exists` although they see no review.
- P2-14 FE - budgets - emulated mobile LCP is 2.9 s on `/`, 2.9 s on `/search` and 2.6 s on a product page at 360 (and 2.9, 2.9, 2.7 at 1280) under 1.6 Mbps and 4x CPU, above the 2.5 s budget. Not measured with Lighthouse; rerun with it before treating as a failure. LCP element on `/` is the hero still.
- P2-15 FE - `features/cart/CartUi.tsx:52` animates `left` and `top` for the add-to-cart flight (layout properties; spec says transforms and opacity), and `listing.css:724` `.rsum__fill` transitions width. Also `Header.tsx:32` the `/` shortcut opens search over an open dialog (two focus traps), and the 403 admin page has no `main` landmark.
- P2-16 FE - misc from ux audit kept after code read: `FilterControls.tsx:172` static `instock-label` id; `listing.css:250` signal-filled count badge with 12 px text; one-off values off the 4 px scale (56, 52, 26, 20, 9 px); `Reviews.tsx:161` average rendered as a bare `<h3>`; `CheckoutPage.tsx:138` Pay disabled with no reason; `listing.css:505` placeholders in `--ink-faint`.
- P2-17 FE - `Listing.tsx:185` failed "Show more" shows only a text line with no Retry control (the button stays, so retry is possible but unlabelled).

## Audit triage

sec: 0 confirmed / 0 dropped (first run FAILED, rerun returned NONE; my own API probing of the same targets also found only P2-13).
ux: 11 confirmed / 4 dropped.
Dropped as false positives:
- reduced-motion missing in listing.css: `base.css:112` is a global reduced-motion reset and `MotionConfig reducedMotion="user"` is set in main.tsx:37.
- `.adm-chart svg` clipping at 360: the chart renders fully with the tooltip inside at 360 (screenshot).
- Listing error shows only a raw message: the error state shows the ProblemDetail title, detail and Retry (verified with a forced 500).
- grid--fill-2/3 stretching a 4:5 card to 500 px: 1 and 3 results are left-aligned at card width.

Screenshots and scratch scripts are in the session scratchpad, not committed.
