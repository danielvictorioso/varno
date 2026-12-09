# Sprint 3 (v1.1.0) Wave 2 rerun

Stack: isolated compose project `varno-qa` (web 18088, api 18080, Mailpit 18025), torn down at the end.
Scripted Playwright (Chromium) at 1280x800 and 360x780, plus API probes through port 18088 with the seeded accounts.
The dev stack (8088, 8080) was never touched.

## Admin screen tour

Captured first, on the fresh stack, before any data was created or any suite ran.
Files in `docs/screenshots/admin/`: dashboard, analytics, products, collections, featured, orders, returns, refund (dialog open on delivered VR-100043, not submitted), customers, reviews, team, audit.
At 360x780: dashboard-360, analytics-360, orders-360.
No `@example.com` address appears in any shot (checked in the page text before each capture).
The featured shot is a viewport capture because a full-page capture caught the sticky save bar mid-page.

## P1 re-check (all pass)

1. Upload: a 3.3 MB JPEG through 18088 returns 201 (API and product editor UI at both widths).
Files over 8 MB up to about 9 MB reach the API and show the friendly line "That image is too large. Use a file under 8 MB and no wider than 6000 px."
Files over 9 MB are stopped by nginx with an HTML 413, but the UI shows the same friendly line.
2. Address `line1` of 121 and 160 characters save (201), 161 gives 400 `validation_failed` on `line1`.
3. Refund of 500 cents then 2147483600 and 2147483647 give 409 `refund_exceeds` with `available` 196500.
4. Double-click on "Submit return request" shows "Return requested" and creates exactly one return, at 1280 and 360.
5. Compare at 360: header stays pinned while the region scrolls, region is a focusable labelled region (Tab reaches it), action buttons are 44px.
6. Analytics draws a dashed previous-period line with the same point count as the current line in 30 days, 90 days and 12 months, and the tooltip shows both values (hover at 1280, tap at 360).
7. Picker rank text is `--ink-muted` (rgb 90,98,112), AA on white.
8. Refund email shows the amount and order only, no staff reason.

## P2 re-check (fixed)

- Email change confirm with a bogus token for a taken address gives `token_invalid`, not `email_taken`.
- Team grant on a soft-deleted account's anonymised email gives 404.
- Shipment events after `delivered` give 409 `invalid_status_transition`.
- Display name with CR, LF or control characters gives 400 on register and on PATCH.
- Admin Featured page renders the 5 featured products with thumbnails.
- `GET /admin/returns/{id}` includes `orderId`.
- Audit summaries read "Refunded $5.00 on order VR-100037", "Shipment update on order VR-100002: delivered".
- Email subjects: "We have your return request RT-100003", "Order VR-100002 was delivered", "Refund for order VR-100037".
- CLI `users list-staff` prints clean tab-separated rows, no DataProtection JSON line.
- Vesper Moonphase description is the new copy.
- Sidebar labels are sentence case (Audit log, Back to store).
- Compare empty state reads "Pick two or three pieces to compare".
- Guest wishlist popover reads "Sign in to save pieces to your wishlist."
- Timelines run oldest first in admin and on the storefront order page.
- Tracking number stays on one line in the admin Shipment card at 1280.
- Refund reason `maxlength` is 280.
- Address button names include the label and street, security buttons are 44px at 360.

## Still open or new

P2 - Audit "Show changes" for role grant and revoke still shows the joined string (`customer,staff` to `customer`) in the roles row, and the API `changes` payload is `["customer,staff","customer"]`.
Expected a list or a plain "Added staff" line (`TeamService.cs` line 106).
P2 - Address validation message for a 161-character `line1` reads "is required (up to 160 characters)", which is misleading when the field is filled.
P2 - Product editor upload errors stack: three failed uploads show three identical alert lines, and they stay after a later success.
P2 - Test flake: `frontend/e2e/reviews.spec.ts` failed once in four runs ("Full name" not found because the cart was empty at `/checkout`).
The test clicks Add to cart, presses Escape and calls `page.goto("/checkout")` without waiting for the add-to-cart response, so the navigation can cancel the request.
Fix in the test by waiting for the cart response or the cart count before navigating.
Not a product defect that I could reproduce by hand.
P2 - Collections duplicate slug returns 409 with code `validation_failed` (the system design contract says this for products, so treated as by design).

No FAIL, P0 or P1.

## Regression

- Playwright suite (UF-01 to UF-08 plus reviews, mobile, search, smoke): 11 tests, passed 11 on three of four full runs, 10 passed and 1 flaky failure once (reviews, see above).
- UF-09 to UF-12 happy paths at 1280 and 360: register, edit name, add address, wishlist add and page, 12 public routes without overflow, admin sweep of 12 routes without overflow or console errors, refund through the admin UI with double-click submit (one refund), return request and cancel, staff and customer 403 on admin team, audit, refund and orders.
- The admin Orders and Customers lists show `@example.com` users after the suite ran, because the suite registers `review-*@example.com` accounts.
This only affects the stack after the tour and does not affect the screenshots.

## Not run

- Wishlist limit 100 (only 32 products).
- Stripe refund path (Fake gateway only).
- Drag-and-drop reorder in the admin UI.
- Cancellation race in `RefundService` (not reproducible by hand).
- Review author "Former customer" after account delete.
- Playwright MCP tools were not used; scripted Playwright was.
- Gemini audits were not rerun (not requested for this rerun).

## Evidence

Screenshots and captures in `docs/qa/s3r/` and the admin tour in `docs/screenshots/admin/`.
