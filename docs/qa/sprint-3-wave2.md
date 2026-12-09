# Sprint 3 (v1.1.0) Wave 2 QA report

Stack: isolated compose project `varno-qa` (web 18088, api 18080, Mailpit 18025), torn down at the end.
Browser walks at 1280x800 and 360x780 with scripted Playwright (Chromium), plus API probes with the seeded accounts.
Existing Playwright suite against 18088: 11 passed.
Audits: sec, edge and ux (agy) all ran; findings were verified at file and line or by reproduction.

## FAIL / P0

None.

## P1

1. Upload through the web container fails for any image over 1 MB.
Repro: as staff, POST `/api/v1/admin/uploads` through `http://localhost:18088` with a 3 MB file.
Observed: nginx HTML `413 Request Entity Too Large`; the same call on the API port reaches the handler.
Expected: images up to 8 MB accepted, errors as ProblemDetail.
Fault: `frontend/nginx.conf` (`location /api/` has no `client_max_body_size`).

2. Address create with `line1` or `line2` of 121 to 160 characters returns 500.
Repro: POST `/api/v1/account/addresses` with `line1` of 150 characters.
Expected: 400 `validation_failed` or success.
Fault: `AccountService.Validate` allows 160, `AddressConfiguration` column is `varchar(120)`.

3. Refund amount near `int.MaxValue` returns 500 when the order already has a partial refund.
Repro: refund 500 cents on a delivered order, then POST a refund of 2147483600.
Expected: 409 `refund_exceeds`.
Fault: `RefundService.cs` around line 53, the SQL predicate `refunded_cents + amount <= total_cents` overflows int.

4. Return request double-click shows "This order can't be returned" instead of the confirmation (360, also 1280).
Repro: customer, delivered order, `/orders/VR-100002/return`, pick 1, reason, double-click "Submit return request".
Observed: exactly one return is created (RT-100004) but the page then shows the not-returnable state.
Expected: the "Return requested" confirmation.
Single click works.
Fault: `frontend/src/routes/orders/ReturnFlowPage.tsx` submit: per-call `onSuccess: setDone` is dropped when `mutate` is called twice (second call gets the in-flight 409); set done from the hook or guard with a ref.

5. Compare page at 360: header does not stick, scroll region not keyboard reachable, action buttons small (known item plus ux audit).
Fault: `frontend/src/routes/compare/ComparePage.tsx` line 75 (`.cmp__scroll` has no `tabIndex`), `frontend/src/styles/catalog.css` (sticky only from 768px, `.cmp__actions .btn` under 44px).

6. Analytics "previous" is a flat average line (known item, ux audit P1: misleading).
Fault: `frontend/src/components/admin/AnalyticsCharts.tsx`, `AnalyticsPage.tsx`; API returns previous totals only.

7. `.adm-picker__rank` uses `--ink-faint` as text colour, below AA contrast (ux audit, verified in `admin-care.css`).

8. Refund email shows the staff refund reason to the customer ("Reason: p").
Fault: `refund_issued` template and its payload in `RefundService`.
Decide whether the reason is customer-facing; if not, drop it from the email or add a separate customer note.

## P2

- `ConfirmEmailChangeAsync` returns 409 `email_taken` before validating the token (email enumeration for anyone holding a userId): `AccountService.cs` near line 119.
- `TeamService.SetRoleAsync` accepts a soft-deleted account by its anonymised email.
- Refund Cancellation: `OperationCanceledException` during `gateway.RefundAsync` can leave a `pending` row and incremented `refunded_cents` (`RefundService.cs` near line 71, from the edge audit, not reproduced).
- Refund reason textarea `maxLength` is 300, backend caps at 280 (`OrderCare.tsx` near line 307).
- Shipment events are accepted after `delivered` (in_transit after delivered returned 200): `ShipmentService.cs`.
- Display name accepts CR and LF characters (stored verbatim); strip control characters on register and PATCH.
- Contract drift: `GET /admin/merchandising/featured` returns `{ productIds }` not the card array; `GET /admin/returns/{id}` has no `orderId`; the collections duplicate slug returns status 409 with code `validation_failed`.
- Audit summaries read "Refunded 135000 cents" (raw cents) and "Added a in_transit event"; `role.*` changes show joined strings (`"customer,staff"`).
- Emails: return_requested subject "Return RT-100003 received" reads like the return_update "is received" mail.
- Admin order timeline is newest first, customer timeline is oldest first; the admin tracking number wraps mid-number at 1280 in the Shipment card.
- Address buttons have identical accessible names for different addresses ("Edit address for Customer"); "Make address for X the default" is awkward; use the label.
- 360 account security page: Change and Sign out text buttons are under 44px tall.
- Strap guide at 1280 uses only the left 40 percent of the width; the case-size diagram labels are about 9px and cramped.
- Compare empty state title is "Pick at least two products" (contract copy: "Pick two or three pieces to compare"); `.cmp__scroll` and `.guide__svg` scroll wrappers lack `tabIndex`.
- Guest wishlist popover copy "Keep pieces you love in one place." (filler).
- CLI `users` commands print a DataProtection warning JSON line on stdout.
- Other ux audit P2s (not individually reproduced): chart radii and borders, `.btn--outlined-danger`, drag indicator shadow, sweep duration, `.rline--off` opacity, raw `q.error.message` in `ReturnsPages.tsx`, hard-coded `SIGNAL` colour in `complications.ts`, tray primary button next to PDP primary.

## Known items confirmed (not new)

- Analytics previous is a flat dashed average line.
- Strap guide table builds from the product list; compare header does not stick at 360.
- Vesper Moonphase description not re-checked.

## Flows walked

All at 1280 and 360 unless noted.
- UF-09 Profile: register, edit name, add address, second address, make default, remove default (other promoted), 10 address limit and 422 (API), preferences toggle persists, change email (API: confirm mail, link works, reuse token_invalid, tampered token_invalid, old email fails, new works), change password (other session 401, current stays), sign out everywhere, delete account (button disabled until DELETE typed, sign-in then fails, session dead), account_deleted mail.
- UF-10 Catalog: 32 products, every card still resolves, 16/8/8 categories, case size facet only on watches, 4 collections with stories, compare 2 and 3 (4th refused with message), strap guide, PDP rails (fits, more like this, recently viewed), complication stills (moon, chrono registers, GMT, date), no horizontal scroll or console errors on 14 public routes.
- UF-11 Care: wishlist hearts (guest popover, signed in toggle, page), order tracking timeline, request a return in the UI (caps, reasons), confirmation, cancel with inline confirm, IDOR and idempotency probes (API), guest order link `?t=` present in the order_placed mail.
- UF-12 as staff: Store admin link in the account menu, upload PNG (201), text 415, 7000 px 413, 9 MB 413 (api), collections create, update, reorder, publish, delete, featured set and reorder with limit and duplicate validation, ship with tracking and delivered event, return approve and receive (stock 50 to 51), Team and Audit show "Admins only" and the API gives 403, refund 403, no Refund control.
- UF-12 as admin: refund partial then full (order becomes refunded, return becomes refunded), same-key replay returns the same refund, same key with a different body returns 409 `idempotency_conflict`, parallel remainder refunds give one 201 and one 409, team grant and revoke, self-demote and last admin 409, audit rows for every action, CLI `users set-role` and `list-staff` work and write actor `cli`.
- Emails: order_placed, order_shipped, order_delivered, return_requested, return_update (approved and received), refund_issued, email_change_confirm, email_change_notice, password_changed, account_deleted all arrive; four rendered at 1280 and 360 with no overflow and no tracking pixels.
- Regression UF-01 to UF-08: Playwright suite 11 passed.

## Not run

- Wishlist limit 100 (only 32 products exist).
- Stripe refund path (Fake gateway only).
- Return refund flow in the admin UI end to end (done through the API).
- Review author "Former customer" after delete (no review by a deletable user seeded; not exercised).
- Drag-and-drop reorder in admin UI (reorder verified through the API and Move up and down controls rendered).
- Playwright MCP was locked by another instance; scripted Playwright was used instead.

## Evidence

Screenshots under `docs/qa/s3/` and the admin tour under `docs/screenshots/admin/` (dashboard, analytics, products, collections, featured, orders, returns, refund, customers, reviews, team, audit).
