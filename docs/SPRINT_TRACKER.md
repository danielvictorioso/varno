# Sprint Tracker

Owner: Main Session.
Default: 2 full-spec vertical sprints; approved features are rescheduled, never dropped.
Flow per sprint: Wave 1 (`studio-builder` backend, then `studio-builder` frontend) -> Wave 2 (`studio-qa-runner`: Gemini audits + Playwright desktop and mobile) -> fix every `FAIL`, `P0`, `P1` -> `studio-release` auto-release.
Done gate: mark a sprint `[x] DONE` only after `git log main -n 1` shows its release merge and its release tag exists.

| Sprint | Goal | Status | Release tag |
| --- | --- | --- | --- |
| 0 | Baseline: branches, Docker, CI, first EF Core migration, skeletons | [x] DONE | - (74871e8) |
| 1 | Core Engine & Design System Foundation | [x] DONE | v0.5.0 (5924425) |
| 2 | Complete Feature Set, Edge Cases & Launch | [x] DONE | v1.0.0 (eac3c74) |
| 3 | A True Store: accounts, catalog depth, customer care, staff admin | [ ] In progress | v1.1.0 |

## Sprint 1 - Core Engine & Design System Foundation (v0.5.0)

Status: [x] DONE
Scope: full schema, auth, the buy loop end to end (catalog, product page with 3D viewer, cart, checkout, orders), the UI shell and the design tokens from `docs/02-system-design.md`.

### User flows to verify (QA, desktop 1280px + mobile 360px)

- [x] UF-01: Browse a category, open a product, switch variants, rotate the 3D model; WebGL-off fallback.
- [x] UF-02: Cart add, update, remove, limits and out-of-stock rollback, drawer and header count.
- [x] UF-03: Register, sign in, sign out, lockout, guest cart merge.
- [x] UF-04: Checkout with reservation, pay (fake gateway decline then success; Stripe test card when a key is configured), double submit, price change, expired reservation.
- [x] UF-05: Order history and detail with timeline; guest order via access token; someone else's order is not found.

### Backend tickets (`[BE]`, Wave 1)

- [x] BE-1.1: Solution layout (`Store.Api`, `Store.Tests`), EF Core model for every table in 6.1 with snake_case naming, `Init` migration, seed (categories, 14 products, variants, still image URLs, dev users).
- [x] BE-1.2: ProblemDetails catalog (6.2), CSRF header guard, rate limiting, health endpoint, JSON logging with traceId.
- [x] BE-1.3: Identity auth with cookie session: register, login, logout, me; lockout; roles seeded.
- [x] BE-1.4: Catalog endpoints: categories, products list (category filter, cursor), product detail.
- [x] BE-1.5: Cart endpoints with guest cookie, limits, availability, merge on login/register.
- [x] BE-1.6: Idempotency middleware (`idempotency_keys`), checkout with re-pricing and conditional stock reservation, `IPaymentGateway` with Stripe and Fake implementations, payments config endpoint.
- [x] BE-1.7: Stripe webhook (signature, dedupe, paid transition), fake payment endpoint, reservation sweeper hosted service, idempotency key sweeper.
- [x] BE-1.8: Orders list and detail (owner or access token).
- [x] BE-1.9: Integration tests (Testcontainers) for every endpoint above, including concurrent checkout on a stock-1 variant (exactly one wins) and idempotent replay.

### Frontend tickets (`[FE]`, Wave 1)

- [x] FE-1.1: Vite + React 19 + TS strict, design tokens (7.2) as CSS variables, self-hosted Archivo, base primitives (Button, Input, Select, Chip, Swatch, Skeleton, SweepLoader, Toast, Drawer, Dialog), Solar icons.
- [x] FE-1.2: Typed API client from the DTOs in 6.3, ProblemDetail error type, TanStack Query setup, `X-Requested-With` header, auth context.
- [x] FE-1.3: App shell: header (categories, search icon placeholder for S2, account, cart count), mobile menu sheet, footer on `--stage`, route transitions.
- [x] FE-1.4: Home (still hero + featured grid) and category pages with grid, skeletons, empty and error states, reveal on first paint.
- [x] FE-1.5: Procedural 3D models (watch, strap, case, leather) and the product page: stage, variant picker driving model and price, specs, gallery, fallback, keyboard rotate, shared layout transition from card.
- [x] FE-1.6: Still renders: a script that renders every variant still from the procedural models into `frontend/public/renders/` (used by cards, cart and orders).
- [x] FE-1.7: Cart drawer and cart page with optimistic updates, add-to-cart choreography, header count roll.
- [x] FE-1.8: Sign in, register, account pages; guest merge reflected in the cart.
- [x] FE-1.9: Checkout (contact, address, shipping method, summary, reservation sweep timer), Stripe Payment Element and fake gateway form, confirmation with polling.
- [x] FE-1.10: Orders list and detail with timeline.

### Sprint audit (`[QA]`, Wave 2)

- [x] AW-1.1: Sprint Audit Mode - visual/UX craft and security/architecture/edge cases; every P0/P1 fixed before release.

### Acceptance criteria

- [x] A real user can complete the buy loop end to end on a fresh database, on desktop and mobile.
- [x] Every data view in scope uses the locked design tokens and has its empty, loading, error and optimistic states.

## Sprint 2 - Complete Feature Set, Edge Cases & Launch (v1.0.0)

Status: [x] DONE
Scope: search, filters and sort; reviews; admin dashboard; home 3D hero; full motion polish; edge-case hardening; launch assets.

### User flows to verify (QA, desktop 1280px + mobile 360px)

- [x] UF-06: Search, filter, sort, URL state, empty results.
- [x] UF-07: Verified-buyer review, non-buyer refused, second review refused, aggregates update.
- [x] UF-08: Admin summary, product create/edit, stock edit, order status moves, review moderation; non-admin refused.

### Backend tickets (`[BE]`, Wave 1)

- [x] BE-2.1: Products list search (`q` on `search` tsvector), filters, sort, facets, total.
- [x] BE-2.2: Reviews list (summary, viewer eligibility) and create, aggregates in transaction.
- [x] BE-2.3: Admin endpoints: summary, products CRUD with variants by sku, stock edit, orders list/detail/status transitions with restock, reviews moderation.
- [x] BE-2.4: Hardening pass: rate limits verified, CORS and headers, concurrency on admin stock edits (xmin), integration tests for every new endpoint.

### Frontend tickets (`[FE]`, Wave 1)

- [x] FE-2.1: Header search, `/search` results with filter rail (1280) and filter sheet (360), sort, URL-synced state, facets.
- [x] FE-2.2: Reviews section: summary with distribution, list, write form with eligibility states.
- [x] FE-2.3: Admin: layout with sidebar, summary with revenue chart and low stock, products table and editor (variants, images, model params with live 3D preview), orders table and detail with status actions, reviews moderation.
- [x] FE-2.4: Home 3D hero (exploded watch assembles on scroll with GSAP ScrollTrigger + R3F), curated collections.
- [x] FE-2.5: Full motion and craft polish pass against 7.3, reduced-motion audit, accessibility pass, performance budgets.
- [x] FE-2.6: Sprint 1 P2 carry-over (docs/qa/sprint-1-wave2-rerun.md): leather roll still render (real rolled leather with tie and flap), bracelet links less tread-like, NATO keepers with stitching, product grid with fewer items than columns fills the row, offline add-to-cart under real offline, stage sweep loader visible on slow 3G, 360 keyboard check of the checkout fields, checkout validation copy and card field grouping, confirmation country name everywhere, live 3D at 60 fps and < 150 draw calls measured.

### Launch copy (`[GTM]`, Wave 1)

- [x] GM-2.1: `README.md`, `marketing/launch-announcement.md`, `marketing/launch-video/SCRIPT.md`.

### Sprint audit (`[QA]`, Wave 2)

- [x] AW-2.1: Sprint Audit Mode - visual/UX craft and security/architecture/edge cases; every P0/P1 fixed before release.

### Launch video (`studio-media`, after Wave 2 passes)

- [x] MP-2.1: HyperFrames MP4 in `marketing/launch-video/` from the QA-passed build.

### Acceptance criteria

- [x] 100% of the features in `docs/02-system-design.md` work end to end, with no regression in the Sprint 1 loop.
- [x] Zero open P0/P1 audit findings; P2 items logged in `docs/DECISIONS.md`.

## Sprint 3 - A True Store: Accounts, Catalog Depth, Customer Care, Staff Admin (v1.1.0)

Status: [ ] In progress
Scope: the owner's review of v1.0.0 (too simple, QA data in the catalog, broken stills, wrong facets, cramped account heading, clipped rail), plus profile and settings, catalog depth, customer depth, admin depth, staff admin docs and a voiced launch film.
Contract: docs/02-system-design.md section 6.4 and section 7.7.

### Pre-plan fixes (from the owner's screenshots)

- [x] `[QA]` FIX-0 Dev database cleaned of QA data (backup in `.git/studio/`), QA moved to the isolated `varno-qa` compose project (D-018)
- [x] `[FE]` FIX-1 Designed image fallback everywhere a product still can be missing
- [x] `[BE]` FIX-2 Facets: case size only for watches; admin rejects `caseSizeMm` on non-watches
- [x] `[FE]` FIX-3 Account greeting: h1 scale, first name, normal case, graceful wrap
- [x] `[FE]` FIX-4 Home rails: snap, hidden scrollbar, prev/next controls, edge fades, full last card

### User flows to verify (QA, desktop 1280px + mobile 360px, isolated stack)

- UF-09 Profile and settings: edit name, change email (confirm link in Mailpit), change password, sign out everywhere, address book with default, preferences, delete account.
- UF-10 Catalog depth: collections and story pages, compare up to 3, strap and size guide, recently viewed, related and "fits this watch".
- UF-11 Customer care: wishlist, tracking timeline, return request and its emails, cancel a return.
- UF-12 Staff admin: sign in as staff (no refunds, team or audit), as admin (all); upload an image, build a collection, reorder featured, ship with tracking, approve and receive a return, refund (Fake), analytics ranges, audit trail, grant and revoke staff, CLI promote.

### Backend tickets (`[BE]`, Wave 1)

- [x] `[BE]` BE-3.1 `Sprint3` migration (every 6.4.2 table and column), `staff` role, `StaffOrAdmin` and `AdminOnly` policies, audit log writer, `users` CLI, team endpoints
- [x] `[BE]` BE-3.2 Account: profile, preferences, email change with confirm, password change, revoke sessions, soft delete, address book; checkout uses the default address
- [x] `[BE]` BE-3.3 Email: `mailpit` service, outbox table dispatcher with MailKit, the ten templates
- [x] `[BE]` BE-3.5 Media: uploads with WebP re-encode, `media-data` volume, `/media` serving and nginx proxy
- [x] `[BE]` BE-3.4 Catalog: 32-product seed with `lugWidthMm`/`widthMm`, collections (public and admin), related and compare endpoints, featured merchandising
- [x] `[BE]` BE-3.6 Customer care: wishlist, shipments and events, returns, refunds (Fake and Stripe), order DTO additions
- [x] `[BE]` BE-3.7 Admin data: customers list and detail, analytics, audit endpoint; seeded demo history for the customer

### Frontend tickets (`[FE]`, Wave 1)

- [x] `[FE]` FE-3.1 Account area redesign: layout with section nav, profile, email, password, sessions, addresses, preferences, delete account; account menu shows "Store admin" for staff and admins
- [x] `[FE]` FE-3.2 Catalog depth: collections index and story pages, compare tray and page, strap and size guide, recently viewed rail, related and "fits" rails, home sections reworked with rails
- [x] `[FE]` FE-3.3 Stills for every variant from the render pipeline (all 32 products), reviewed at 1280 and 360
- [x] `[FE]` FE-3.7 Watch complications in the 3D generator (chronograph registers and pushers, GMT hand, moonphase, small seconds, date) and re-rendered stills, so every watch matches its name
- [x] `[FE]` FE-3.4 Customer care: wishlist hearts and page, order tracking timeline, return request flow and returns list, checkout address picker
- [x] `[FE]` FE-3.5 Admin: role-aware sidebar, image upload in the product editor, collections editor, featured order, customers, shipments and returns, refunds dialog
- [x] `[FE]` FE-3.6 Admin: analytics dashboard (range switch, revenue, orders, AOV, top products, category mix), audit log, team page

### Docs and launch (`[GTM]`)

- [ ] `[GTM]` GTM-3.1 `docs/ADMIN.md` and a README "Store admin" section: reaching `/admin`, seeded credentials from `.env` `SEED__*`, roles, promoting with the CLI or the Team page, a screenshot tour
- [x] `[GTM]` GTM-3.2 Launch film script and storyboard (`marketing/launch-video/SCRIPT.md`): 3-second hook, 60-90 s, 16:9 master and 9:16 cut, music bed, captions, ElevenLabs voice
- [ ] `[GTM]` GTM-3.3 Launch film render with real captured screens of the QA-passed build

### Sprint audit (`[QA]`, Wave 2)

- [x] `[QA]` QA-3.1 Gemini security, edge-case and ux audits; Playwright UF-01 to UF-12 at 1280 and 360 on the isolated stack
- [x] `[QA]` QA-3.2 Fix every FAIL, P0 and P1; rerun the failed checks
- [x] [QA] QA-3.2a backend fixes for Wave 2 P1-2, P1-3, P1-6 (API), P1-8 and backend P2s

### Acceptance criteria

- Zero QA data in the dev database after QA; every product card and line shows a still or the designed fallback.
- Staff can reach `/admin` from the account menu and the docs explain how; staff cannot refund, manage the team or read the audit log.
- All ten emails arrive in Mailpit and render on desktop and mobile widths.
- The launch film is 60-90 s with a natural voiceover, captions and a 9:16 cut.
- `v1.1.0` tag on `main` after `promote.ps1` passes every gate.
