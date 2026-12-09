# Sprint 3 final verification (v1.1.0, dev at fda0a25)

Result: PASS (no FAIL, P0 or P1).
Isolated stack only (varno-qa, web 18088, api 18080); torn down with its volume at the end.

## Tour capture
Admin tour recaptured at 1280x800 into `docs/screenshots/admin/` (dashboard, analytics, products, collections, featured, orders, returns, refund, customers, reviews, team, audit) plus dashboard-360, analytics-360 and orders-360 at 360x780.
The refund dialog was opened on delivered order VR-100043 and not submitted.
Audit entries were made through the admin UI: variant stock edit, collection description edit, order VR-100003 marked packed, staff granted then revoked on customer@varno.test.
The role entry's "Show changes" is open in `audit.png`.
No `@example.com` user appears in any tour shot, except the Actor email filter placeholder (see P2).
While revoking, the wrong Remove button was clicked once (staff@varno.test); staff was re-added immediately, so the audit log carries two extra team entries.

## Fix round 2 checks (1280 and 360)
- Address line 161 chars: "Keep this to 160 characters or fewer." at both widths.
- Role audit changes render as a list (Before: customer, staff struck through; After: customer).
- Product editor upload errors: two bad uploads show one alert; a good upload clears it. Both widths.
- Sidebar runs full page height in full-page shots at 1280.
- Audit filters show three visible labels (Search, Type, Actor email), aligned in a row at 1280 and stacked at 360.
- Analytics 30 days, 90 days and 12 months: no overflow at 360 or 1280, Top products revenue fits.
- KPI "None in the previous period" appears where the previous figure is 0.
- Dashboard "All orders" subtitle under Orders by status.

## Playwright suite (default 4 workers, after warm-up)
Run 1: 11 passed (17.2 s).
Run 2: 11 passed (14.4 s).
Run 3: 11 passed (15.2 s).
No failure, so no contention triage, `--workers 2` rerun or `docker stats` capture was needed.
Slowest tests were 14 s (reviews) and 12 s (buy loop); per-request timings were not instrumented.

## Regression
12 public routes plus the 404 page at 1280 and 360: no horizontal overflow, no console errors.
Register, wishlist add and wishlist page, address add, account pages (overview, addresses, security, preferences) at both widths: pass, no console errors.
Admin analytics and audit at both widths: no console errors.

## Open
P2 - Audit "Actor email" placeholder reads name@example.com, visible in `audit.png` and `au` at 360.
P2 - Audit summary for packing an order reads "moved from paid to fulfilled" while the UI calls the status Packed.

## Not run
Full UF-09..UF-12 beyond the happy paths above (refund and return flows were covered in the previous rerun, not repeated).
Gemini audits, Stripe path, drag reorder.
Per-request timing capture.
