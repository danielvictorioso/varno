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
