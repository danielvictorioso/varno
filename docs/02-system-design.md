# System Design

Owner: Main Session (Phase 2)
Status: Locked 2026-12-09
Scope: 100% of the full app specs (all sprints), not just the MVP.

## 1. Locked Vision & Stack

A direct-to-consumer web store for watches and small accessories (straps, cases, leather goods).
Shoppers browse a curated catalog, inspect each piece in an interactive 3D viewer that follows the chosen variant, buy with Stripe, and track their orders; the owner runs catalog, stock, orders and reviews from an admin dashboard.
Brand and copy come from `docs/01-gtm-brief.md`; the store is named **Varno** (order numbers `VR-100001` onward).

| Layer | Choice | Reason |
| --- | --- | --- |
| Frontend | React 19 + TypeScript on Vite, TanStack Query, React Router, Motion, React Three Fiber + drei | Typed SPA with server-state caching; Motion for UI choreography; R3F for the 3D viewer inside React |
| Backend | C# ASP.NET Core 10 (LTS) Minimal APIs, EF Core 10 + Npgsql, EFCore.NamingConventions (snake_case), FluentValidation, ProblemDetails | Fast, typed, first-class Postgres support, RFC 7807 built in |
| Database | PostgreSQL 17 | Transactions and conditional updates for stock, `tsvector` search, `jsonb` specs |
| Migrations | EF Core migrations (`backend/src/Store.Api/Migrations`) | Native to EF Core; generated and applied in the .NET SDK container |
| Auth | ASP.NET Core Identity (`users`, `roles`, `user_roles`, ...) with an httpOnly cookie session; roles `customer`, `admin` | Proven password hashing and lockout; cookies keep tokens out of JS |
| Payments | `IPaymentGateway`: `StripeGateway` (Payment Element, test mode, webhooks) and `FakeGateway` (tests, and local runs with no Stripe key, labelled in the UI) | Real Stripe flow without making QA depend on a key |
| Tests | xUnit + Testcontainers (Postgres) + `WebApplicationFactory`; Vitest for frontend units; Playwright E2E | Integration tests hit a real database |
| Hosting/CI | Docker compose: `db` (postgres:17), `api` (multi-stage, sdk:10.0 -> aspnet:10.0), `web` (Vite build on nginx, proxies `/api` to `api`), `stripe` (stripe-cli listen, profile `stripe`); dev override with `dotnet watch` and Vite HMR; GitHub Actions | .NET is not installed on the host: every .NET command runs in `mcr.microsoft.com/dotnet/sdk:10.0` |

Ports: web `http://localhost:8088`, api `http://localhost:8080` (dev: Vite `5173` proxying `/api`), db `5432` (dev only).

## 2. Feature Inventory

| ID | Feature | Sprint | Notes |
| --- | --- | --- | --- |
| F-01 | Design system and app shell (header, cart drawer, footer, route transitions) | 1 | Tokens in section 7 |
| F-02 | Catalog: categories, product grid with cursor pagination | 1 | Watches, Straps, Cases & Leather |
| F-03 | Product page: gallery, variant picker, specs, 3D viewer that follows the variant | 1 | Procedural models, static fallback |
| F-04 | Cart: guest cookie cart, add/update/remove, cart drawer, merge on sign-in | 1 | Max 10 per line, 20 lines |
| F-05 | Accounts: register, sign in, sign out, me | 1 | Identity, cookie session |
| F-06 | Checkout: contact, shipping address, shipping method, Stripe payment, 15-minute stock reservation | 1 | Idempotency-Key, server price re-check |
| F-07 | Orders: confirmation page, order history, order detail with status timeline | 1 | Guests via order access token |
| F-08 | Search, filters (category, price, material, case size, in stock) and sort | 2 | Postgres full text |
| F-09 | Reviews and ratings from verified buyers | 2 | One per product per user |
| F-10 | Admin dashboard: summary, products and variants, stock, orders and status, review moderation | 2 | Role `admin` |
| F-11 | Home page with the 3D hero moment and curated collections | 2 | S1 ships a simple home (hero still + featured grid) |
| F-12 | Full motion polish, edge-case hardening, launch assets | 2 | |
| F-13 | Profile and settings: name, email change, password, sessions, address book, preferences, soft delete | 3 | Section 6.4 |
| F-14 | Catalog depth: 32 products with stills, collections with stories, compare, strap and size guide, recently viewed, related | 3 | |
| F-15 | Customer care: wishlist, shipment tracking, returns, transactional email via Mailpit | 3 | |
| F-16 | Admin depth: staff role, uploads, collections and merchandising, customers, refunds, analytics, audit log, team | 3 | Roles `staff`, `admin` |
| F-17 | Staff admin docs and a voiced launch film | 3 | ElevenLabs |

## 3. User Flows

### UF-01: Browse and inspect (S1)

Actor: shopper (guest or signed in).
Steps: open home -> pick a category -> scroll the grid -> open a product -> switch variants (finish, dial, strap) and watch the 3D model update -> rotate and zoom the model.
Success: variant price, stock label and model match the chosen variant.
Failure: unknown slug shows the not-found state; WebGL unavailable or reduced data shows the still image with no broken canvas.

### UF-02: Cart (S1)

Steps: add to cart from the product page -> drawer opens with the line animating in -> change quantity -> remove a line -> close and reopen the drawer from the header.
Success: header count and subtotal update optimistically, then match the server.
Failure: out of stock or quantity above available shows an inline message and rolls back; more than 10 per line or 20 lines is refused with `cart_limit`.

### UF-03: Account (S1)

Steps: register (email, password, display name) or sign in -> guest cart merges into the account cart (quantities summed, capped by stock and limits) -> sign out.
Failure: email already used (`email_taken`), wrong credentials (`invalid_credentials`, no hint which field), 5 failures lock the account for 15 minutes (`account_locked`).

### UF-04: Checkout and pay (S1)

Steps: cart -> checkout (email prefilled when signed in, shipping address, standard or express) -> `POST /checkout` reserves stock for 15 minutes and returns the payment client secret -> pay with Stripe Payment Element (test card 4242 4242 4242 4242) or the fake gateway form -> confirmation page.
Success: order `paid`, stock decremented, cart converted, confirmation shows order number and items.
Failure: price changed since add (`price_changed`, cart refreshed), out of stock (`out_of_stock` per line), card declined (order stays `pending_payment`, retry allowed until the reservation expires), reservation expired (`reservation_expired`, back to cart), double submit (same Idempotency-Key returns the same order).

### UF-05: Orders (S1)

Steps: signed-in user opens Account -> Orders -> an order -> sees items, totals, address and the status timeline.
Guests reach their order from the confirmation link (`/orders/{number}?t=<accessToken>`).
Failure: someone else's order is `not_found`.

### UF-06: Search, filter, sort (S2)

Steps: type in the header search -> results page -> filter by category, price range, material, case size, in stock -> sort by featured, newest, price asc/desc, rating.
Success: URL holds every filter, back button restores it, counts update.
Empty: no results shows the query, a clear-filters action and featured products.

### UF-07: Reviews (S2)

Steps: verified buyer (has a `paid` or later order item for the product) opens the product -> writes a rating (1-5), title and body -> it appears at the top and the average updates.
Failure: not a buyer (`not_verified_buyer`), second review (`review_exists`).

### UF-08: Admin (S2)

Steps: admin signs in -> dashboard summary (revenue 30 days, orders by status, low stock) -> products: create, edit, archive, edit variants (price, stock, options) -> orders: filter by status, move along `paid -> fulfilled -> shipped -> delivered` or cancel (releases or restocks) -> reviews: hide or publish.
Failure: non-admin gets `forbidden`; illegal status move gets `invalid_status_transition`.

## 4. Program Flows

```mermaid
sequenceDiagram
    actor User
    participant FE as Web
    participant API as Api
    participant DB as Postgres
    participant PG as Stripe
    User->>FE: Place order
    FE->>API: POST /api/v1/checkout (Idempotency-Key)
    API->>DB: BEGIN; re-price cart; UPDATE product_variants SET stock_reserved = stock_reserved + q WHERE id = v AND stock_on_hand - stock_reserved >= q
    API->>DB: INSERT order (pending_payment, reservation_expires_at = now()+15m); COMMIT
    API->>PG: Create PaymentIntent (metadata order_id, idempotency key = order id)
    API-->>FE: 201 {orderId, number, clientSecret, provider, expiresAt}
    FE->>PG: confirmPayment (Payment Element)
    PG-->>API: webhook payment_intent.succeeded
    API->>DB: dedupe stripe_events; order -> paid; on_hand -= q; reserved -= q; cart -> converted
    FE->>API: GET /api/v1/orders/{number}?t=token (poll until paid, max 20s)
```

```mermaid
sequenceDiagram
    participant Job as ReservationSweeper (hosted service, every 60s)
    participant DB as Postgres
    Job->>DB: SELECT orders WHERE status = 'pending_payment' AND reservation_expires_at < now() FOR UPDATE SKIP LOCKED
    Job->>DB: reserved -= q per item; order -> expired; order_events row
```

## 5. Data Model (ERD)

```mermaid
erDiagram
    USERS ||--o{ ORDERS : places
    USERS ||--o| CARTS : owns
    USERS ||--o{ REVIEWS : writes
    CATEGORIES ||--o{ PRODUCTS : groups
    PRODUCTS ||--o{ PRODUCT_VARIANTS : has
    PRODUCTS ||--o{ PRODUCT_IMAGES : shows
    PRODUCTS ||--o{ REVIEWS : receives
    CARTS ||--o{ CART_ITEMS : holds
    PRODUCT_VARIANTS ||--o{ CART_ITEMS : in
    ORDERS ||--o{ ORDER_ITEMS : contains
    ORDERS ||--o{ ORDER_EVENTS : tracks
    PRODUCT_VARIANTS ||--o{ ORDER_ITEMS : sold_as
```

## 6. Strict API & Schema Contract

Locked in Phase 2 before any builder spawns.
`studio-backend` and `studio-frontend` build against it and reuse these names and shapes verbatim; any change is logged in `docs/DECISIONS.md` first.
Money is integer cents (`*_cents`) in USD everywhere; timestamps are `timestamptz` in UTC, serialized ISO 8601; JSON is camelCase; ids are UUID v7 strings generated by the API.

### 6.1 Tables

All tables are created in Sprint 1, including the ones Sprint 2 features use.

| Table | Column | Type | Null | Default | Keys & indexes |
| --- | --- | --- | --- | --- | --- |
| `users` | Identity columns (`id uuid`, `user_name`, `normalized_user_name`, `email`, `normalized_email`, `email_confirmed`, `password_hash`, `security_stamp`, `concurrency_stamp`, `lockout_end`, `lockout_enabled`, `access_failed_count`, ...) | Identity | Identity | Identity | PK `id`; unique `normalized_email` |
| `users` | `display_name` | `varchar(80)` | no | | |
| `users` | `created_at` | `timestamptz` | no | `now()` | |
| `roles`, `user_roles`, `user_claims`, `role_claims`, `user_logins`, `user_tokens` | Identity defaults, snake_case | | | | Seeded roles `customer`, `admin` |
| `categories` | `id` | `uuid` | no | | PK |
| `categories` | `slug` | `varchar(60)` | no | | unique |
| `categories` | `name` | `varchar(80)` | no | | |
| `categories` | `sort_order` | `int` | no | `0` | |
| `products` | `id` | `uuid` | no | | PK |
| `products` | `slug` | `varchar(120)` | no | | unique |
| `products` | `name` | `varchar(120)` | no | | |
| `products` | `tagline` | `varchar(160)` | no | | |
| `products` | `description` | `text` | no | | |
| `products` | `category_id` | `uuid` | no | | FK `categories`; index |
| `products` | `kind` | `varchar(20)` | no | | check in (`watch`,`strap`,`case`,`leather`) |
| `products` | `specs` | `jsonb` | no | `'{}'` | e.g. `{"caseSizeMm":39,"movement":"Automatic","waterResistanceM":100,"material":"Steel"}` |
| `products` | `model` | `jsonb` | no | `'{}'` | procedural model base params, section 7.4 |
| `products` | `status` | `varchar(12)` | no | `'draft'` | check in (`draft`,`active`,`archived`); index |
| `products` | `featured_rank` | `int` | yes | | |
| `products` | `rating_avg` | `numeric(3,2)` | no | `0` | |
| `products` | `rating_count` | `int` | no | `0` | |
| `products` | `search` | `tsvector` | no | generated stored from name (A), tagline (B), description (C) | GIN index |
| `products` | `created_at`, `updated_at` | `timestamptz` | no | `now()` | index `created_at` |
| `product_variants` | `id` | `uuid` | no | | PK |
| `product_variants` | `product_id` | `uuid` | no | | FK `products` cascade; index |
| `product_variants` | `sku` | `varchar(40)` | no | | unique |
| `product_variants` | `name` | `varchar(120)` | no | | e.g. `Steel / Slate dial / Black leather` |
| `product_variants` | `options` | `jsonb` | no | `'{}'` | `{"finish":"steel","dial":"slate","strap":"black-leather"}` |
| `product_variants` | `price_cents` | `int` | no | | check `> 0`; index |
| `product_variants` | `compare_at_cents` | `int` | yes | | check `> price_cents` |
| `product_variants` | `stock_on_hand` | `int` | no | `0` | check `>= 0` |
| `product_variants` | `stock_reserved` | `int` | no | `0` | check `>= 0 AND stock_reserved <= stock_on_hand` |
| `product_variants` | `position` | `int` | no | `0` | |
| `product_variants` | `is_active` | `boolean` | no | `true` | |
| `product_variants` | `xmin` | system | | | EF concurrency token |
| `product_images` | `id` | `uuid` | no | | PK |
| `product_images` | `product_id` | `uuid` | no | | FK cascade; index (`product_id`,`position`) |
| `product_images` | `variant_id` | `uuid` | yes | | FK `product_variants` set null |
| `product_images` | `url`, `alt` | `varchar(400)`, `varchar(200)` | no | | |
| `product_images` | `position` | `int` | no | `0` | |
| `carts` | `id` | `uuid` | no | | PK |
| `carts` | `token` | `varchar(64)` | no | | unique (random 32 bytes, base64url) |
| `carts` | `user_id` | `uuid` | yes | | FK `users`; unique partial where `status = 'active'` |
| `carts` | `status` | `varchar(12)` | no | `'active'` | check in (`active`,`converted`,`merged`) |
| `carts` | `created_at`, `updated_at` | `timestamptz` | no | `now()` | |
| `cart_items` | `id` | `uuid` | no | | PK |
| `cart_items` | `cart_id` | `uuid` | no | | FK cascade; unique (`cart_id`,`variant_id`) |
| `cart_items` | `variant_id` | `uuid` | no | | FK `product_variants` |
| `cart_items` | `quantity` | `int` | no | | check `between 1 and 10` |
| `cart_items` | `unit_price_cents` | `int` | no | | price when added, for `price_changed` |
| `cart_items` | `added_at` | `timestamptz` | no | `now()` | |
| `orders` | `id` | `uuid` | no | | PK |
| `orders` | `number` | `varchar(16)` | no | | unique, `VR-` + 6 digits from sequence `order_number_seq` start 100001 |
| `orders` | `access_token` | `varchar(64)` | no | | random; guests read their order with it |
| `orders` | `user_id` | `uuid` | yes | | FK `users`; index (`user_id`,`created_at desc`) |
| `orders` | `cart_id` | `uuid` | no | | FK `carts` |
| `orders` | `email` | `varchar(254)` | no | | |
| `orders` | `status` | `varchar(20)` | no | `'pending_payment'` | check in (`pending_payment`,`paid`,`fulfilled`,`shipped`,`delivered`,`cancelled`,`expired`); index (`status`,`created_at`) |
| `orders` | `shipping_method` | `varchar(10)` | no | | check in (`standard`,`express`) |
| `orders` | `shipping_address` | `jsonb` | no | | `ShippingAddress` DTO |
| `orders` | `subtotal_cents`, `shipping_cents`, `tax_cents`, `total_cents` | `int` | no | | tax is 0 (prices include tax) |
| `orders` | `currency` | `char(3)` | no | `'USD'` | |
| `orders` | `payment_provider` | `varchar(10)` | no | | `stripe` or `fake` |
| `orders` | `payment_intent_id` | `varchar(80)` | yes | | unique |
| `orders` | `reservation_expires_at` | `timestamptz` | no | | partial index where `status = 'pending_payment'` |
| `orders` | `created_at`, `updated_at` | `timestamptz` | no | `now()` | |
| `orders` | `paid_at` | `timestamptz` | yes | | |
| `order_items` | `id` | `uuid` | no | | PK |
| `order_items` | `order_id` | `uuid` | no | | FK cascade; index |
| `order_items` | `product_id`, `variant_id` | `uuid` | no | | FK, index `variant_id` |
| `order_items` | `product_name`, `variant_name`, `sku` | `varchar` | no | | snapshot |
| `order_items` | `unit_price_cents`, `quantity`, `line_total_cents` | `int` | no | | |
| `order_events` | `id` | `uuid` | no | | PK |
| `order_events` | `order_id` | `uuid` | no | | FK cascade; index (`order_id`,`created_at`) |
| `order_events` | `status` | `varchar(20)` | no | | |
| `order_events` | `note` | `varchar(280)` | yes | | |
| `order_events` | `actor` | `varchar(10)` | no | | `system`, `customer`, `admin` |
| `order_events` | `created_at` | `timestamptz` | no | `now()` | |
| `reviews` | `id` | `uuid` | no | | PK |
| `reviews` | `product_id` | `uuid` | no | | FK cascade; index (`product_id`,`status`,`created_at desc`) |
| `reviews` | `user_id` | `uuid` | no | | FK; unique (`product_id`,`user_id`) |
| `reviews` | `rating` | `smallint` | no | | check `between 1 and 5` |
| `reviews` | `title` | `varchar(80)` | no | | |
| `reviews` | `body` | `varchar(2000)` | no | | |
| `reviews` | `status` | `varchar(10)` | no | `'published'` | check in (`published`,`hidden`) |
| `reviews` | `created_at` | `timestamptz` | no | `now()` | |
| `idempotency_keys` | `scope` | `varchar(80)` | no | | PK (`scope`,`key`); scope = user id or cart token |
| `idempotency_keys` | `key` | `varchar(80)` | no | | |
| `idempotency_keys` | `request_hash` | `char(64)` | no | | SHA-256 of method + path + body |
| `idempotency_keys` | `status_code` | `int` | yes | | null while in flight |
| `idempotency_keys` | `response_body` | `jsonb` | yes | | |
| `idempotency_keys` | `created_at` | `timestamptz` | no | `now()` | expires after 24 h (sweeper) |
| `stripe_events` | `id` | `varchar(80)` | no | | PK (Stripe event id) |
| `stripe_events` | `type` | `varchar(80)` | no | | |
| `stripe_events` | `processed_at` | `timestamptz` | no | `now()` | |

Rating aggregates (`rating_avg`, `rating_count`) are recomputed in the same transaction as any review insert or status change.
Seed (dev and E2E, idempotent): 3 categories, 14 active products (8 watches, 6 accessories) with 2-4 variants each, one variant with stock 1 and one with stock 0, one `admin` user and one `customer` user whose credentials live only in `backend/seed/dev-users.json` and `.env.example`.

### 6.2 Error codes

| `code` | Status | When |
| --- | --- | --- |
| `validation_failed` | 400 | A field fails validation (`errors[]` lists each field) |
| `unauthorized` | 401 | Missing or expired session |
| `invalid_credentials` | 401 | Sign-in email or password wrong (never says which) |
| `account_locked` | 423 | 5 failed sign-ins; locked 15 minutes |
| `forbidden` | 403 | Authenticated but not allowed (non-admin on `/admin`) |
| `csrf_failed` | 403 | Mutating request without the `X-Requested-With: store` header |
| `not_found` | 404 | Resource missing or not visible to the caller |
| `email_taken` | 409 | Register with an existing email |
| `idempotency_conflict` | 409 | Same `Idempotency-Key`, different body |
| `idempotency_in_flight` | 409 | Same key while the first request is still running |
| `out_of_stock` | 409 | Requested quantity exceeds available (`errors[]` per `variantId` with `available`) |
| `price_changed` | 409 | Cart unit price differs from the current price at checkout (cart is re-priced) |
| `review_exists` | 409 | Second review by the same user on a product |
| `concurrent_edit` | 409 | Admin `PUT` with an `If-Match` that no longer matches the product's current version (someone saved first) |
| `invalid_status_transition` | 409 | Admin order move not allowed from the current status |
| `reservation_expired` | 410 | Paying for an order whose 15-minute reservation lapsed |
| `cart_limit` | 422 | More than 10 of a line or more than 20 lines |
| `cart_empty` | 422 | Checkout with no items |
| `not_verified_buyer` | 403 | Review without a paid order for the product |
| `payment_declined` | 402 | Fake gateway decline (Stripe declines surface in the Payment Element) |
| `rate_limited` | 429 | Over 10 auth or 30 cart mutations per minute per IP |
| `payments_unavailable` | 503 | Stripe call failed or not configured while provider is `stripe` |

### 6.3 Endpoints

Every error is an RFC 7807 `application/problem+json` body:

```json
{
  "type": "https://store.local/problems/<code>",
  "title": "Human-readable summary",
  "status": 400,
  "detail": "What went wrong for this request",
  "instance": "/api/v1/resource/123",
  "code": "stable_machine_code",
  "traceId": "00-...",
  "errors": [{ "field": "email", "message": "must be a valid email" }]
}
```

Conventions:

- Base path `/api/v1`; JSON only; mutating requests need `X-Requested-With: store` (CSRF guard alongside `SameSite=Lax` cookies).
- Session cookie `store_session` (httpOnly, `SameSite=Lax`, `Secure` outside Development, 14 days sliding); guest cart cookie `cart_token` (httpOnly, 60 days).
- Lists use cursor pagination: query `cursor` (opaque) and `limit` (1-48, default 24); response `{ "items": [...], "nextCursor": "string|null" }`.
- Auth column: `public`, `user` (any signed-in), `admin`.

Shared DTOs:

```ts
type Money = number; // integer cents, USD
type User = { id: string; email: string; displayName: string; roles: ("customer" | "admin")[] };
type Category = { id: string; slug: string; name: string };
type VariantOptions = { finish?: string; dial?: string; strap?: string; color?: string; size?: string };
type Variant = { id: string; sku: string; name: string; options: VariantOptions; priceCents: Money; compareAtCents: Money | null; available: number; isActive: boolean };
type Image = { url: string; alt: string; variantId: string | null };
type ModelParams = { type: "watch" | "strap" | "case" | "leather"; [key: string]: unknown };
type ProductCard = { id: string; slug: string; name: string; tagline: string; kind: string; category: Category; fromPriceCents: Money; compareAtCents: Money | null; image: Image; ratingAvg: number; ratingCount: number; inStock: boolean };
type ProductDetail = ProductCard & { description: string; specs: Record<string, string | number>; model: ModelParams; variants: Variant[]; images: Image[] };
type CartLine = { id: string; variantId: string; productSlug: string; productName: string; variantName: string; image: Image; unitPriceCents: Money; currentPriceCents: Money; quantity: number; available: number; lineTotalCents: Money };
type Cart = { id: string; lines: CartLine[]; itemCount: number; subtotalCents: Money; freeShippingThresholdCents: 25000 };
type ShippingAddress = { fullName: string; line1: string; line2?: string; city: string; region: string; postalCode: string; country: string /* ISO 3166-1 alpha-2 */; phone?: string };
type OrderStatus = "pending_payment" | "paid" | "fulfilled" | "shipped" | "delivered" | "cancelled" | "expired";
type OrderItem = { productSlug: string; productName: string; variantName: string; sku: string; image: Image; unitPriceCents: Money; quantity: number; lineTotalCents: Money };
type OrderEvent = { status: OrderStatus; note: string | null; createdAt: string };
type OrderSummary = { id: string; number: string; status: OrderStatus; totalCents: Money; itemCount: number; createdAt: string };
type Order = OrderSummary & { email: string; items: OrderItem[]; shippingAddress: ShippingAddress; shippingMethod: "standard" | "express"; subtotalCents: Money; shippingCents: Money; taxCents: Money; events: OrderEvent[]; reservationExpiresAt: string | null; paidAt: string | null };
type Review = { id: string; rating: 1 | 2 | 3 | 4 | 5; title: string; body: string; authorName: string; createdAt: string; status?: "published" | "hidden" };
```

Shipping: `standard` 1200 cents, free when subtotal >= 25000; `express` 2800 cents always.

#### Health

- `GET /health` - public - `200 {"status":"ok","db":"ok"}` or `503`. Sprint 1.

#### Auth (Sprint 1)

- `POST /api/v1/auth/register` - public - body `{ email (<=254, valid), password (12-128, not all one class), displayName (1-80) }` - `201 User`, sets session, merges guest cart - errors `400 validation_failed`, `409 email_taken`, `429 rate_limited`.
- `POST /api/v1/auth/login` - public - body `{ email, password }` - `200 User`, sets session, merges guest cart - errors `401 invalid_credentials`, `423 account_locked`, `429 rate_limited`.
- `POST /api/v1/auth/logout` - user - `204`, clears session (guest gets a fresh empty cart on next call).
- `GET /api/v1/auth/me` - public - `200 User` or `401 unauthorized`.

#### Catalog (Sprint 1, extended in Sprint 2)

- `GET /api/v1/categories` - public - `200 Category[]` ordered by `sort_order`.
- `GET /api/v1/products` - public - query S1: `category` (slug), `cursor`, `limit`; S2 adds `q` (<=100), `priceMin`, `priceMax` (cents), `material` (repeatable), `caseSize` (repeatable mm), `inStock` (bool), `sort` (`featured` default, `newest`, `price_asc`, `price_desc`, `rating`; when `q` is present and `sort` is omitted, results order by text rank, then `id`) - `200 { items: ProductCard[], nextCursor, total: number, facets?: { materials: {value,count}[], caseSizes: {value,count}[], priceRange: {min,max} } }` (`facets` from Sprint 2) - only `active` products.
- `GET /api/v1/products/{slug}` - public - `200 ProductDetail` - `404 not_found` (also for draft/archived).

#### Cart (Sprint 1)

- `GET /api/v1/cart` - public - `200 Cart` (creates a guest cart and cookie when none).
- `POST /api/v1/cart/items` - public - body `{ variantId, quantity (1-10) }` - adds or increments - `200 Cart` - errors `404 not_found`, `409 out_of_stock`, `422 cart_limit`.
- `PATCH /api/v1/cart/items/{lineId}` - public - body `{ quantity (1-10) }` - `200 Cart` - errors `404`, `409 out_of_stock`, `422 cart_limit`.
- `DELETE /api/v1/cart/items/{lineId}` - public - `200 Cart`.

#### Checkout and payments (Sprint 1)

- `POST /api/v1/checkout` - public - **Idempotency-Key required** (UUID) - body `{ email, shippingAddress: ShippingAddress, shippingMethod }` - re-prices the cart, reserves stock for 15 minutes, creates the order and the payment - `201 { orderId, number, accessToken, totalCents, provider: "stripe"|"fake", clientSecret: string|null, publishableKey: string|null, reservationExpiresAt }` - errors `400`, `409 price_changed`, `409 out_of_stock`, `409 idempotency_conflict`, `422 cart_empty`, `503 payments_unavailable`.
  Re-sending checkout for a cart that already has a `pending_payment` order with unexpired reservation returns that order (same body).
- `POST /api/v1/payments/fake/{orderId}` - public, only when provider is `fake` - body `{ accessToken, cardNumber }` (`4242424242424242` succeeds, `4000000000000002` declines) - `200 Order` (paid) - errors `402 payment_declined`, `404`, `410 reservation_expired`.
- `POST /api/v1/webhooks/stripe` - Stripe signature - handles `payment_intent.succeeded` (paid) and `payment_intent.payment_failed` (event row only; reservation stays until expiry) - `200` always after signature check; duplicates ignored via `stripe_events`.
- `GET /api/v1/payments/config` - public - `200 { provider, publishableKey|null }`.

#### Orders (Sprint 1)

- `GET /api/v1/orders` - user - `cursor`, `limit` - `200 { items: OrderSummary[], nextCursor }`, newest first.
- `GET /api/v1/orders/{number}` - user owner, or public with query `t=<accessToken>` - `200 Order` - `404 not_found` otherwise.

#### Reviews (Sprint 2)

- `GET /api/v1/products/{slug}/reviews` - public - `cursor`, `limit`, `sort` (`newest`, `rating_desc`, `rating_asc`) - `200 { items: Review[], nextCursor, summary: { avg, count, distribution: {"1":n,...,"5":n} }, viewer: { canReview: boolean, reason: "not_signed_in"|"not_verified_buyer"|"review_exists"|null } }`.
- `POST /api/v1/products/{slug}/reviews` - user - body `{ rating (1-5), title (3-80), body (20-2000) }` - `201 Review` - errors `400`, `403 not_verified_buyer`, `409 review_exists`.

#### Admin (Sprint 2, role `admin`)

- `GET /api/v1/admin/summary` - `200 { revenue30dCents, orders30d, ordersByStatus: Record<OrderStatus, number>, lowStock: { variantId, sku, productName, variantName, available }[] (available <= 3), revenueByDay: { date, cents }[] (30 days) }`.
- `GET /api/v1/admin/products` - `q`, `status`, `cursor`, `limit` - `200 { items: (ProductCard & { status, variantCount, stockTotal })[], nextCursor }`.
- `POST /api/v1/admin/products` - body `{ slug, name, tagline, description, categoryId, kind, specs, model, status, featuredRank|null, images: {url,alt,variantSku|null}[], variants: { sku, name, options, priceCents, compareAtCents|null, stockOnHand, position, isActive }[] (>=1) }` - `201 ProductDetail & { status }` - errors `400`, `409 validation_failed` on duplicate slug or sku (field-level).
- `GET /api/v1/admin/products/{id}` - `200 ProductDetail & { status, variants: (Variant & { stockOnHand, stockReserved })[] }`.
- `PUT /api/v1/admin/products/{id}` - same body as POST, full replace of product fields, images and variants (variants matched by `sku`; removed variants become `isActive=false`, never deleted) - requires `If-Match` with the `ETag` from `GET /admin/products/{id}` (the product row `xmin`) - `200` with a new `ETag` - `409 concurrent_edit` when it no longer matches; a missing `If-Match` is `400 validation_failed`.
- `PATCH /api/v1/admin/variants/{id}/stock` - body `{ stockOnHand (>= stockReserved) }` - `200 Variant & { stockOnHand, stockReserved }`.
- `GET /api/v1/admin/orders` - `status`, `q` (number or email), `cursor`, `limit` - `200 { items: (OrderSummary & { email })[], nextCursor }`.
- `GET /api/v1/admin/orders/{id}` - `200 Order`.
- `POST /api/v1/admin/orders/{id}/status` - body `{ status, note? }` - allowed: `paid->fulfilled`, `fulfilled->shipped`, `shipped->delivered`, `paid|fulfilled->cancelled` (restocks) - `200 Order` - `409 invalid_status_transition`.
- `GET /api/v1/admin/reviews` - `status`, `cursor` - `200 { items: (Review & { productSlug, productName })[], nextCursor }`.
- `PATCH /api/v1/admin/reviews/{id}` - body `{ status }` - `200 Review` (recomputes aggregates).

### 6.4 Sprint 3 additions (v1.1.0)

Locked 2026-12-09 before any Sprint 3 builder spawns; same conventions as 6.1 to 6.3.
One EF Core migration `Sprint3` creates every table and column below.

#### 6.4.1 Roles and staff access

| Role | Can |
| --- | --- |
| `customer` | Storefront, own account, own orders, returns, wishlist, reviews |
| `staff` | Everything under `/admin` except refunds, team and audit log: summary and analytics, products and image uploads, collections and merchandising, orders, shipments, returns, reviews, customers (read only) |
| `admin` | Everything `staff` can, plus refunds, team (grant and revoke `staff`/`admin`) and the audit log |

- Policies: `StaffOrAdmin` on every `/api/v1/admin/*` route; `AdminOnly` on refunds, `/admin/team*` and `/admin/audit`.
- `User.roles` becomes `("customer" | "staff" | "admin")[]`.
- CLI (no HTTP): `docker compose exec api dotnet Store.Api.dll users set-role --email <email> --role <customer|staff|admin>` and `users list-staff`; exits non-zero with a message for an unknown email or role; refuses to demote the last admin; writes an audit row with actor `cli`.
- The seeded admin comes from `Seed__AdminEmail` / `Seed__AdminPassword` (`.env`, defaults in `docker-compose.yml` for local only); a seeded staff user comes from `Seed__StaffEmail` / `Seed__StaffPassword`.

#### 6.4.2 New and changed tables

| Table | Column | Type | Null | Default | Keys & indexes |
| --- | --- | --- | --- | --- | --- |
| `users` | `deleted_at` | `timestamptz` | yes | | partial index where not null |
| `users` | `pref_newsletter`, `pref_new_arrivals`, `pref_review_reminders` | `boolean` | no | `false`, `false`, `true` | |
| `addresses` | `id` | `uuid` | no | | PK |
| `addresses` | `user_id` | `uuid` | no | | FK `users` cascade; index |
| `addresses` | `label` | `varchar(40)` | yes | | e.g. "Home" |
| `addresses` | `full_name`, `line1`, `line2`, `city`, `region`, `postal_code`, `country`, `phone` | as `ShippingAddress` (`country char(2)`, `line2`/`phone` null) | | | |
| `addresses` | `is_default_shipping` | `boolean` | no | `false` | unique partial (`user_id`) where true |
| `addresses` | `created_at`, `updated_at` | `timestamptz` | no | `now()` | max 10 per user |
| `collections` | `id` | `uuid` | no | | PK |
| `collections` | `slug` | `varchar(80)` | no | | unique |
| `collections` | `title` | `varchar(80)` | no | | |
| `collections` | `dek` | `varchar(200)` | no | | one-line standfirst |
| `collections` | `story` | `text` | no | `''` | paragraphs separated by blank lines, plain text, max 6000 chars |
| `collections` | `hero_product_id` | `uuid` | yes | | FK `products` set null |
| `collections` | `status` | `varchar(12)` | no | `'draft'` | check in (`draft`,`published`) |
| `collections` | `sort_order` | `int` | no | `0` | |
| `collections` | `created_at`, `updated_at` | `timestamptz` | no | `now()` | |
| `collection_products` | `collection_id`, `product_id` | `uuid` | no | | PK pair; FKs cascade |
| `collection_products` | `position` | `int` | no | `0` | |
| `wishlist_items` | `user_id`, `product_id` | `uuid` | no | | PK pair; FKs cascade; max 100 per user |
| `wishlist_items` | `created_at` | `timestamptz` | no | `now()` | |
| `shipments` | `id` | `uuid` | no | | PK |
| `shipments` | `order_id` | `uuid` | no | | FK cascade; unique |
| `shipments` | `carrier` | `varchar(40)` | no | | `ups`, `fedex`, `usps`, `dhl` |
| `shipments` | `tracking_number` | `varchar(60)` | no | | |
| `shipments` | `estimated_delivery` | `date` | yes | | |
| `shipments` | `created_at` | `timestamptz` | no | `now()` | |
| `shipment_events` | `id` | `uuid` | no | | PK |
| `shipment_events` | `shipment_id` | `uuid` | no | | FK cascade; index (`shipment_id`,`occurred_at`) |
| `shipment_events` | `status` | `varchar(20)` | no | | check in (`label_created`,`in_transit`,`out_for_delivery`,`delivered`,`exception`) |
| `shipment_events` | `location` | `varchar(80)` | yes | | |
| `shipment_events` | `note` | `varchar(280)` | yes | | |
| `shipment_events` | `occurred_at` | `timestamptz` | no | `now()` | |
| `return_requests` | `id` | `uuid` | no | | PK |
| `return_requests` | `number` | `varchar(16)` | no | | unique, `RT-` + 6 digits from `return_number_seq` start 100001 |
| `return_requests` | `order_id` | `uuid` | no | | FK; index |
| `return_requests` | `user_id` | `uuid` | no | | FK; index (`user_id`,`created_at desc`) |
| `return_requests` | `status` | `varchar(12)` | no | `'requested'` | check in (`requested`,`approved`,`rejected`,`received`,`refunded`,`cancelled`); index (`status`,`created_at`) |
| `return_requests` | `reason` | `varchar(20)` | no | | check in (`changed_mind`,`wrong_size`,`not_as_described`,`damaged`,`other`) |
| `return_requests` | `note` | `varchar(1000)` | yes | | customer note |
| `return_requests` | `resolution_note` | `varchar(280)` | yes | | staff note shown to the customer |
| `return_requests` | `created_at`, `updated_at` | `timestamptz` | no | `now()` | |
| `return_items` | `return_id`, `order_item_id` | `uuid` | no | | PK pair; FKs cascade |
| `return_items` | `quantity` | `int` | no | | check `>= 1` |
| `refunds` | `id` | `uuid` | no | | PK |
| `refunds` | `order_id` | `uuid` | no | | FK; index |
| `refunds` | `return_id` | `uuid` | yes | | FK set null |
| `refunds` | `amount_cents` | `int` | no | | check `> 0` |
| `refunds` | `reason` | `varchar(280)` | no | | |
| `refunds` | `provider` | `varchar(10)` | no | | `stripe` or `fake` |
| `refunds` | `provider_ref` | `varchar(80)` | yes | | Stripe refund id |
| `refunds` | `status` | `varchar(10)` | no | | check in (`succeeded`,`pending`,`failed`) |
| `refunds` | `created_by` | `uuid` | no | | FK `users` |
| `refunds` | `created_at` | `timestamptz` | no | `now()` | |
| `orders` | `refunded_cents` | `int` | no | `0` | check `<= total_cents` |
| `orders` | `status` | | | | check adds `refunded` (set when `refunded_cents = total_cents`) |
| `email_outbox` | `id` | `uuid` | no | | PK |
| `email_outbox` | `to_email` | `varchar(254)` | no | | |
| `email_outbox` | `template` | `varchar(40)` | no | | see 6.4.5 |
| `email_outbox` | `payload` | `jsonb` | no | | |
| `email_outbox` | `status` | `varchar(10)` | no | `'pending'` | check in (`pending`,`sent`,`failed`); index (`status`,`created_at`) |
| `email_outbox` | `attempts` | `int` | no | `0` | max 5, backoff 2^n minutes |
| `email_outbox` | `last_error` | `varchar(400)` | yes | | |
| `email_outbox` | `created_at` / `sent_at` | `timestamptz` | no / yes | `now()` / | |
| `media_assets` | `id` | `uuid` | no | | PK; file stored as `<id>.webp` in the `media-data` volume |
| `media_assets` | `width`, `height`, `bytes` | `int` | no | | |
| `media_assets` | `uploaded_by` | `uuid` | no | | FK `users` |
| `media_assets` | `created_at` | `timestamptz` | no | `now()` | |
| `audit_log` | `id` | `uuid` | no | | PK |
| `audit_log` | `actor_user_id` | `uuid` | yes | | FK set null (null for `cli`/`system`) |
| `audit_log` | `actor_label` | `varchar(254)` | no | | email at the time, `cli` or `system` |
| `audit_log` | `action` | `varchar(60)` | no | | e.g. `product.update`, `order.status`, `refund.create`, `role.grant` |
| `audit_log` | `entity_type` | `varchar(40)` | no | | index (`entity_type`,`entity_id`) |
| `audit_log` | `entity_id` | `varchar(64)` | no | | |
| `audit_log` | `summary` | `varchar(280)` | no | | human sentence |
| `audit_log` | `changes` | `jsonb` | yes | | `{ field: [before, after] }`, secrets never logged |
| `audit_log` | `ip` | `varchar(45)` | yes | | |
| `audit_log` | `created_at` | `timestamptz` | no | `now()` | index desc |

- Every staff or admin mutation writes exactly one `audit_log` row in the same transaction.
- Soft delete: `DELETE /account` sets `deleted_at`, replaces email with `deleted+<id>@invalid.varno`, display name `Former customer`, clears password, addresses, wishlist and cart, updates the security stamp; orders, returns and reviews stay (review author shows `Former customer`).

#### 6.4.3 Seed (dev and E2E, idempotent)

- 32 active products: 16 watches, 8 straps, 8 cases and leather goods, every one original, 2-4 variants each, every variant with a rendered still at `/renders/<sku>.webp`.
- Watch specs add `lugWidthMm` (18, 20 or 22); straps add `widthMm`; the strap guide and related products use them.
- 4 published collections with stories (for example "Field notes", "Salt and steel", "After hours", "The travel kit"), 6-8 products each.
- Users: admin, staff, customer (env-driven credentials only); the customer has 2 addresses, 3 delivered or shipped orders with shipments, 1 return, 2 wishlist items, so every screen has real content.

#### 6.4.4 Error codes (additions)

| `code` | Status | When |
| --- | --- | --- |
| `reauth_failed` | 403 | `currentPassword` wrong on email change, password change or delete account |
| `token_invalid` | 400 | Email-change token wrong or expired |
| `address_limit` | 422 | More than 10 addresses |
| `wishlist_limit` | 422 | More than 100 wishlist items |
| `return_not_allowed` | 409 | Order not `delivered`, older than 30 days after delivery, or quantity above what is left to return |
| `refund_exceeds` | 409 | Refund above `total_cents - refunded_cents` |
| `refund_failed` | 502 | Gateway refused the refund (row kept with `failed`) |
| `last_admin` | 409 | Removing or demoting the only admin, or an admin demoting themselves |
| `unsupported_media` | 415 | Upload is not a decodable JPEG, PNG or WebP |
| `payload_too_large` | 413 | Upload over 8 MB or over 6000 px on a side |

#### 6.4.5 Endpoints (additions)

DTOs:

```ts
type Role = "customer" | "staff" | "admin";
type User = { id: string; email: string; displayName: string; roles: Role[] };
type Image = { url: string; alt: string; variantId: string | null };   // cards, lines and items may carry image: Image | null
type Address = ShippingAddress & { id: string; label: string | null; isDefaultShipping: boolean };
type Preferences = { newsletter: boolean; newArrivals: boolean; reviewReminders: boolean };
type Profile = User & { createdAt: string; preferences: Preferences; pendingEmail: string | null };
type CollectionCard = { slug: string; title: string; dek: string; heroImage: Image | null; productCount: number };
type Collection = CollectionCard & { story: string[] /* paragraphs */; products: ProductCard[] };
type ShipmentEvent = { status: "label_created" | "in_transit" | "out_for_delivery" | "delivered" | "exception"; location: string | null; note: string | null; occurredAt: string };
type Shipment = { carrier: "ups" | "fedex" | "usps" | "dhl"; trackingNumber: string; trackingUrl: string; estimatedDelivery: string | null; events: ShipmentEvent[] };
type ReturnStatus = "requested" | "approved" | "rejected" | "received" | "refunded" | "cancelled";
type ReturnReason = "changed_mind" | "wrong_size" | "not_as_described" | "damaged" | "other";
type ReturnRequest = { id: string; number: string; orderNumber: string; status: ReturnStatus; reason: ReturnReason; note: string | null; resolutionNote: string | null; items: { orderItemId: string; productName: string; variantName: string; image: Image | null; quantity: number; unitPriceCents: Money }[]; refundCents: Money; createdAt: string; updatedAt: string };
type Refund = { id: string; amountCents: Money; reason: string; provider: "stripe" | "fake"; status: "succeeded" | "pending" | "failed"; createdAt: string; returnNumber: string | null };
// Order gains: refundedCents: Money; shipment: Shipment | null; returns: { number: string; status: ReturnStatus }[]; returnableUntil: string | null; items[].id and items[].returnableQuantity
type AuditEntry = { id: string; actor: string; action: string; entityType: string; entityId: string; summary: string; changes: Record<string, [unknown, unknown]> | null; createdAt: string };
```

Account (user):

- `GET /api/v1/account` - `200 Profile`.
- `PATCH /api/v1/account` - body `{ displayName?: 1-80, preferences?: Partial<Preferences> }` - `200 Profile`.
- `POST /api/v1/account/email` - body `{ newEmail, currentPassword }` - `202 Profile` (`pendingEmail` set), sends `email_change_confirm` to the new address and `email_change_notice` to the old - `403 reauth_failed`, `409 email_taken`, `429 rate_limited`.
- `POST /api/v1/account/email/confirm` - public - body `{ userId, newEmail, token }` - `200 User` (email changed, security stamp updated, this session re-signed) - `400 token_invalid`.
- `POST /api/v1/account/password` - body `{ currentPassword, newPassword }` - `204`, security stamp updated (signs out every other session), current session re-signed, `password_changed` email - `403 reauth_failed`, `400`.
- `POST /api/v1/account/sessions/revoke` - body `{ currentPassword }` - `204`, signs out every session including this one.
- `DELETE /api/v1/account` - body `{ currentPassword, confirm: "DELETE" }` - `204`, soft delete per 6.4.2, `account_deleted` email to the old address.
- `GET /api/v1/account/addresses` - `200 Address[]` default first.
- `POST /api/v1/account/addresses` - body `ShippingAddress & { label?, isDefaultShipping? }` - `201 Address` (the first address becomes default) - `422 address_limit`.
- `PUT /api/v1/account/addresses/{id}` - same body - `200 Address`.
- `DELETE /api/v1/account/addresses/{id}` - `204` (deleting the default promotes the newest remaining).
- Security stamp validation interval is zero, so revoked sessions fail on their next request with `401 unauthorized`; a soft-deleted user cannot sign in (`invalid_credentials`).

Catalog (public):

- `GET /api/v1/collections` - `200 CollectionCard[]` (published, `sort_order`).
- `GET /api/v1/collections/{slug}` - `200 Collection` - `404 not_found`.
- `GET /api/v1/products/{slug}/related` - `200 { sameCategory: ProductCard[] (<= 8), fits: ProductCard[] (<= 8) }`; `fits` = straps whose `widthMm` equals a watch's `lugWidthMm`, or watches a strap fits.
- `GET /api/v1/products/compare?slugs=a,b,c` - 2-3 slugs - `200 ProductDetail[]` in the given order - `400 validation_failed`.
- Recently viewed and the compare tray are client state (`localStorage`, max 12 and 3), no API.

Wishlist (user):

- `GET /api/v1/wishlist` - `200 ProductCard[]` newest first. `PUT /api/v1/wishlist/{productId}` - `204` idempotent - `422 wishlist_limit`. `DELETE /api/v1/wishlist/{productId}` - `204`.
- `GET /api/v1/wishlist/ids` - `200 string[]` (to paint hearts without loading cards).

Orders and returns (user):

- `GET /api/v1/orders/{number}` adds `shipment`, `refundedCents`, `returns`, `returnableUntil`, `items[].id`, `items[].returnableQuantity`.
- `POST /api/v1/orders/{number}/returns` - **Idempotency-Key** - body `{ reason, note?, items: { orderItemId, quantity }[] (>= 1) }` - `201 ReturnRequest`, `return_requested` email - `409 return_not_allowed`.
- `GET /api/v1/returns` - `cursor`, `limit` - `200 { items: ReturnRequest[], nextCursor }`. `GET /api/v1/returns/{number}` - `200 ReturnRequest`.
- `POST /api/v1/returns/{number}/cancel` - only from `requested` - `200 ReturnRequest`.

Admin (`StaffOrAdmin` unless marked **admin**):

- `GET /api/v1/admin/analytics?range=30d|90d|12m` - `200 { range, totals: { revenueCents, orders, aovCents, refundedCents, returnRate, newCustomers }, previous: same shape for the prior period, revenueSeries: { date, cents, orders }[] (day buckets, month for 12m), previousSeries: { date, cents, orders }[] (same length, the prior period's buckets in order), topProducts: { productId, name, units, cents }[] (10), byCategory: { slug, name, cents }[], statusMix: Record<OrderStatus, number> }`.
- `POST /api/v1/admin/uploads` - multipart field `file` - decoded and re-encoded to WebP (quality 88, long edge <= 2400 px, metadata stripped) - `201 { url: "/media/<id>.webp", width, height }` - `413`, `415`. Admin product `images[].url` now accepts `/renders/`, `/media/` or `https://`.
- `GET /media/{id}.webp` - public, served by the API from the `media-data` volume (nginx proxies `/media/`), `Cache-Control: public, max-age=31536000, immutable`.
- Collections: `GET /api/v1/admin/collections`, `POST` (body `{ slug, title, dek, story, heroProductId|null, status, sortOrder, productIds: string[] }`), `GET/PUT/DELETE /api/v1/admin/collections/{id}` (PUT is a full replace, `productIds` order is the position).
- Merchandising: `GET /api/v1/admin/merchandising/featured` - `200 (ProductCard & { status, featuredRank })[]` in rank order, drafts included; `PUT /api/v1/admin/merchandising/featured` - body `{ productIds: string[] (<= 12) }` - sets `featured_rank` in that order and clears it on the rest - `200`.
- Customers (read only): `GET /api/v1/admin/customers` - `q` (email or name), `cursor`, `limit` - `200 { items: { id, email, displayName, createdAt, ordersCount, totalSpentCents, lastOrderAt|null, deleted: boolean }[], nextCursor }`; `GET /api/v1/admin/customers/{id}` - `200 { customer, addresses: Address[], orders: OrderSummary[], returns: ReturnRequest[] }`.
- Shipments: `POST /api/v1/admin/orders/{id}/shipment` - body `{ carrier, trackingNumber, estimatedDelivery? }` - only from `fulfilled`, moves the order to `shipped`, adds `label_created`, sends `order_shipped` - `200 Order`. `POST /api/v1/admin/orders/{id}/shipment/events` - body `{ status, location?, note?, occurredAt? }` - `delivered` also moves the order to `delivered` - `200 Order`.
- Returns: `GET /api/v1/admin/returns` - `status`, `cursor` - `200 { items: (ReturnRequest & { email })[], nextCursor }`; `GET /api/v1/admin/returns/{id}` - `200 ReturnRequest & { email, orderId }`; `GET /api/v1/admin/products` rows add `featuredRank`; `POST /api/v1/admin/returns/{id}/status` - body `{ status: approved|rejected|received, resolutionNote? }` - allowed `requested->approved|rejected`, `approved->received` (restocks the returned quantities) - each sends `return_update` - `409 invalid_status_transition`.
- **admin** Refunds: `POST /api/v1/admin/orders/{id}/refunds` - **Idempotency-Key** - body `{ amountCents, reason, returnId? }` - Fake gateway succeeds at once; Stripe calls the Refunds API on the order's PaymentIntent when `Payments__Provider=stripe` - `201 Refund`, updates `refunded_cents`, sets the return to `refunded` when `returnId` is given, `refund_issued` email - `409 refund_exceeds`, `502 refund_failed`. `GET /api/v1/admin/orders/{id}` adds `refunds: Refund[]`.
- **admin** Team: `GET /api/v1/admin/team` - `200 { id, email, displayName, roles }[]` (staff and admins); `POST /api/v1/admin/team` - body `{ email, role: staff|admin }` - the account must exist - `200` - `404 not_found`; `DELETE /api/v1/admin/team/{userId}` - back to `customer` - `204` - `409 last_admin`.
- **admin** Audit: `GET /api/v1/admin/audit` - `q`, `entityType`, `actor`, `cursor`, `limit` - `200 { items: AuditEntry[], nextCursor }`.

#### 6.4.6 Email

- Compose service `mailpit` (`axllent/mailpit`, SMTP 1025 inside the network, UI `http://localhost:8025`, port from `MAILPIT_UI_PORT`); API settings `Email__Host`, `Email__Port`, `Email__From` (`Varno <hello@varno.test>`).
- An outbox dispatcher (`BackgroundService`, every 5 s) sends `pending` rows with MailKit; mutations only insert outbox rows in their own transaction.
- Templates (HTML with the brand tokens, inline CSS, 600 px, plus a plain-text part): `order_placed` (on paid), `order_shipped`, `order_delivered`, `return_requested`, `return_update`, `refund_issued`, `email_change_confirm`, `email_change_notice`, `password_changed`, `account_deleted`.
- Links use `Web__Origin`; no tracking pixels.

## 7. Visual Craft & Interaction Spec

Locked in Phase 2 before any builder spawns.
`studio-frontend` reuses these tokens verbatim; `studio-qa` (Playwright and the Gemini ux audit) checks against them.

### 7.1 Direction

Mode: Persuade for home, Operate-leaning commerce for catalog, cart, checkout, account and admin; the product page is Experience-lite around the 3D viewer.
World: **the instrument**. A watch is a precision instrument, so the store reads like a well-made one: a cool mineral ground, a graphite-navy ink, a wide technical grotesk, hairline measured rules, and one signal orange used the way a dive watch uses its seconds hand.
The one bold thing: the **sweep**. The signal orange appears only on live, moving or "now" things (the active variant marker, the progress sweep of loaders and the reservation timer, the 3D viewer's rotation hint, the add-to-cart confirmation tick), never as a background fill or a CTA ground.
Sources: ui-ux-pro-max proposed dark plus gold with Cormorant/Montserrat (rejected: the generic luxury default any jeweller brief lands on); the trade dealer proposed navy on white with an orange accent and Archivo (taken and reworked: cooler ground, orange demoted from CTA to signal).
Anti-default review: not cream-serif-terracotta (cool ground, no serif), not near-black-with-acid accent (light ground), no glass, no mesh gradients, no eyebrow labels, no identical icon-card grids, no mono small labels; buttons carry no appended arrows.

### 7.2 Tokens

| Area | Spec |
| --- | --- |
| Typography | Archivo variable (self-hosted, `wght` 300-700, `wdth` 62-125). Display: `wdth` 118, weight 500, tracking -3.5%, line-height 0.98. Headings `wdth` 108, weight 500, tracking -1.5%. Body and UI: `wdth` 100, weight 400; labels and buttons weight 500; sentence case everywhere. Prices and counts use `font-variant-numeric: tabular-nums`. Scale (rem, fluid with `clamp`): display 3.5->6.5, h1 2.5->3.5, h2 1.75->2.25, h3 1.25->1.5, body-lg 1.125, body 1, small 0.875, micro 0.75 (min 12px). Body line-height 1.55, measure 64ch. |
| Color (light, the only theme in v1) | `--ground #F2F3F1` (mineral), `--surface #FFFFFF`, `--surface-sunk #E7E9E6`, `--stage #1A1F27` (3D stage and footer), `--ink #151B26` (text, primary buttons), `--ink-muted #5A6270`, `--ink-faint #8A919C` (non-text only), `--rule #D5D8D4` (hairlines), `--rule-strong #B9BEB8`, `--signal #E4571E` (the sweep; non-text or >= 24px text only), `--signal-ink #B8410F` (signal as text, 4.9:1 on ground), `--success #2F6B4F`, `--warning #8A5A00`, `--danger #B3261E`, `--info #2C5A8C`, `--focus #2C5A8C` (2px ring, 2px offset). Selection: `--ink` on `#D9E2EC`. |
| Spacing | 4px base: 4, 8, 12, 16, 24, 32, 48, 64, 96, 128. Page gutter 16 (360), 24 (768), 40 (1280), 64 (1920). Content max 1360px; reading max 64ch. |
| Shape | Controls (buttons, inputs, selects, chips) radius 4; media and panels radius 8; pills only for filter chips and the cart count badge; the 3D stage radius 8. |
| Elevation | Borders, not shadows: 1px `--rule` on surfaces. Only overlays (cart drawer, menus, dialogs, toasts) take a shadow: `0 24px 48px -12px rgba(21,27,38,.18), 0 2px 6px rgba(21,27,38,.06)` (neutral ink, never coloured). Scrim `rgba(21,27,38,.42)`. |
| Buttons | Primary: `--ink` ground, `--surface` text, 48px tall (44 min on mobile), padding 0 24. Secondary: 1px `--ink` border, transparent. Quiet: text with underline on hover. Destructive: `--danger` text button. One primary per view. |
| Icons | Solar (linear, 1.5 stroke) via Iconify, 20/24px; itshover animated icons only for cart, search and menu. |
| Imagery | Product stills rendered from the same procedural 3D models on a `--surface-sunk` studio sweep, 4:5 crop; no stock photography; all images have alt text. |

### 7.3 Motion

Library ownership: Motion owns component and route motion; R3F owns the 3D scene; GSAP ScrollTrigger is used only for the Sprint 2 home hero scroll; CSS owns hover, focus and press.

| Class | Duration | Easing | Use |
| --- | --- | --- | --- |
| Press | 100 ms | `ease-out` | scale 0.98 on buttons, cards lift 2px on hover (180 ms) |
| Micro | 180 ms | `cubic-bezier(.2,.8,.2,1)` | hover, focus, chip select, tab underline |
| Panel | spring `{ stiffness: 380, damping: 36 }` | spring | cart drawer, menus, dialogs, filter sheet |
| Route | 320 ms | `cubic-bezier(.22,1,.36,1)` | fade + 12px rise on enter, fade on exit; product card image shares a layout transition into the product page hero (`layoutId`) |
| Sweep | 900 ms | linear, loop | loaders: a 2px signal arc sweeping a circle (never a generic spinner) |
| Reveal | 420 ms, stagger 40 ms, max 8 items | `cubic-bezier(.22,1,.36,1)` | product grid first paint only; not on scroll |

Micro-interactions: add-to-cart morphs the button into a signal tick for 900 ms while a thumbnail arcs into the header cart (Motion layout); the header count rolls digit by digit; quantity steppers nudge on limit; variant swatches slide a signal marker; price changes cross-fade with tabular numerals; the reservation timer on checkout is a signal sweep that turns `--danger` under 2 minutes.
`prefers-reduced-motion: reduce`: every transform animation becomes an opacity cross-fade under 120 ms or none; the 3D viewer stops auto-rotate and idles; the sweep loader becomes a static arc with text.

### 7.4 3D

- Procedural models built in R3F from `products.model` plus the selected variant's `options` (no third-party model files): watch = case (lathe profile), bezel, dial with indices, hands, crown, lugs and strap; strap, case and leather goods have their own generators.
- Materials: `MeshPhysicalMaterial` with finish presets (`steel`, `black-pvd`, `bronze`, `titanium`), dial colours from options, leather and rubber roughness presets; one studio HDRI environment (drei `Environment` preset `studio`, local file), contact shadows.
- Product page stage: `--stage` ground, `OrbitControls` (rotate and zoom, damped, no pan, polar limits), auto-rotate 0.4 until first interaction, a signal rotation hint ring that fades after first drag, hands set to the visitor's local time and the seconds hand sweeping (the sweep motif).
- Loading: the canvas is lazy (`React.lazy` plus `IntersectionObserver`), shows the product still with the sweep loader until the first frame; `dpr [1, 2]`, `frameloop="demand"` when idle.
- Fallback: no WebGL, `Save-Data`, or a failed context shows the still image gallery; never a broken canvas.
- Sprint 2 home hero: one watch assembles from exploded parts as the visitor scrolls the first 120vh (GSAP ScrollTrigger scrubbing the R3F scene), then settles beside the headline; reduced motion shows it assembled.
- Budget: viewer chunk <= 250 KB gzip (three + R3F + drei subset), 60 fps on a mid laptop, under 150 draw calls.

### 7.5 Layout and breakpoints

| Breakpoint | Changes |
| --- | --- |
| 360 | One column; header: logo, search icon, cart; menu sheet; product page stacks stage (1:1) above info; sticky add-to-cart bar; filter sheet from bottom |
| 768 | Two-column product grid; checkout single column with summary collapsible |
| 1280 | Four-column grid with filter rail (Sprint 2); product page 7/5 split, stage sticky; checkout two columns (form 7, summary 5, summary sticky); admin sidebar layout |
| 1920 | Content capped at 1360 with wider gutters; product stage grows to 760px tall max |

Product page (1280):

```
| logo   Watches  Straps  Cases & leather          search  account  cart(2) |
|------------------------------------------------------------------------|
| [ 3D stage, sticky, --stage ground ]      | Name (h1)                   |
| [ rotate hint ring ]                      | tagline, rating             |
| [ still thumbnails row ]                  | price (tabular)             |
|                                           | Finish  [o][o][o]            |
|                                           | Dial    [o][o]               |
|                                           | Strap   [ select ]           |
|                                           | [ Add to cart          ]     |
|                                           | stock label, shipping note   |
|                                           | Specs (definition list)      |
|------------------------------------------------------------------------|
| Description | Reviews (S2)                                             |
```

### 7.6 Required states

| View | Loading | Empty | Error | Optimistic |
| --- | --- | --- | --- | --- |
| Product grid | Skeleton cards in the exact 4:5 + two-line shape | "Nothing in this category yet" + link to all watches | ProblemDetail `title`/`detail` + Retry | - |
| Product page | Still image + skeleton info column | - | 404 page with search and featured | Variant switch is instant (client data) |
| Cart drawer / page | Line skeletons | "Your cart is empty" + featured three | Inline per line (`out_of_stock` shows available) | Quantity and remove update at once, roll back on error with a toast |
| Checkout | Button in-flight state, fields disabled | Redirect to cart when `cart_empty` | Field errors inline from `errors[]`; banner for `price_changed` / `out_of_stock` listing the lines | - |
| Payment | Sweep loader in the Payment Element slot | - | Decline message under the card field, retry kept | - |
| Confirmation | Polls up to 20 s with "Confirming payment" sweep | - | After 20 s: "Payment received, confirmation is taking longer" + refresh | - |
| Orders list / detail | Row skeletons | "No orders yet" + shop link | Retry | - |
| Search results (S2) | Skeleton grid, facets keep last values | Query echoed, clear filters, featured | Retry | Filters apply instantly, URL updated |
| Reviews (S2) | Skeleton rows | "No reviews yet" + write prompt for buyers | Retry | New review appears at top, rolls back on error |
| Admin tables (S2) | Row skeletons | Contextual empty with primary action | Retry | Stock edit and status move update at once, roll back on `409` |

Toasts: bottom-center on mobile, bottom-right on desktop, 4 s, pause on hover, `role="status"`.
Forms: labels above fields, 16px inputs on mobile (no zoom), errors below the field in `--danger` with an icon, `aria-describedby` wired.

### 7.7 Sprint 3 screens (v1.1.0)

Same world, tokens and motion as 7.1 to 7.6; no new tokens.
Mode: Operate for account, wishlist, tracking, returns and admin; Read for collection stories and the strap and size guide; compare is Operate.
The sweep stays the one bold thing: signal orange marks only the live or current step (the active tracking checkpoint, the selected analytics range underline, the chart's current-period line marker), never a fill or a button.
Anti-default review: no avatar circles with initials, no settings cards in a 3-up grid, no KPI tiles with coloured icons, no pastel status pills, no gradient charts, no eyebrow labels over headings.

#### Account area

```
1280: | Account (h1 "Hello, Marisol")                                   Sign out |
      | full name, email (body, ink-muted)                                     |
      |-----------------------------------------------------------------------|
      | Overview      |  Section h2                                          |
      | Orders        |  hairline-ruled rows: label (small, muted) / value /  |
      | Returns       |  quiet "Edit" at the row end; edit expands inline     |
      | Wishlist      |  (no modal) with Save (primary) and Cancel (quiet)    |
      | Addresses     |                                                       |
      | Preferences   |                                                       |
      | Security      |                                                       |
360:  h1, then a section list (full-width 56px rows with chevrons) that pushes each section as its own route; back link at the top.
```

- Section nav: 220px column, text links 44px tall, the current one in `--ink` weight 500 with a 2px `--ink` bar at its left; others `--ink-muted`. Routes `/account`, `/account/orders`, `/account/returns`, `/account/wishlist`, `/account/addresses`, `/account/preferences`, `/account/security`.
- Overview: three ruled summary rows (latest order with status and tracking link, default address, wishlist count) plus "Store admin" as a quiet link row for staff and admins (also in the header account menu).
- Addresses: a 2-column list of address blocks at 1280 (1 at 360) in 1px `--rule` panels radius 8; the default carries a "Default" text tag in `--ink-muted` (not a pill); actions Edit, Make default, Remove (destructive text). Add address opens the same inline form below the list. Limit reached shows the reason in place of the add button.
- Preferences: three switch rows (label, one-line explanation, switch at the row end); saved optimistically with a toast; note that order and account emails are always sent.
- Security: rows for Email (with pending-change notice and "Resend" when `pendingEmail`), Password, "Sign out everywhere", then a separated "Delete account" zone at the bottom: a `--danger` text button that opens a dialog requiring the current password and typing DELETE; the confirm button stays disabled until both are valid.
- Every sensitive action asks for the current password in the expanded form, never on a separate page.
- States: row skeletons; errors inline under the field; success toast; email change shows "Check {newEmail} for a confirmation link" inline.

#### Collections and stories

- `/collections`: an index of 4 collections as large alternating rows at 1280 (still 7 columns, text 5: h2 title, dek, product count, "Explore"), single column at 360. No card grid.
- `/collections/{slug}`: Read mode. Hero: the hero product's still on `--surface-sunk` 16:9 (4:5 at 360) with the h1 title and dek beside it at 1280, below at 360; story paragraphs at 64ch with a drop of 48px between the story and the grid; then the product grid (existing cards); a "More collections" rail at the end.
- Home gets a "Collections" section using the same rows (two shown) and rails for "New in" and "Recently viewed".

#### Compare

- A compare toggle ("Compare" checkbox-style quiet button) on cards and the product page; a bottom tray (Panel motion) shows up to 3 thumbnails, "Compare (n)" primary when n >= 2, "Clear" quiet; the 4th add shows an inline message in the tray.
- `/compare?p=a,b,c`: sticky header row of products (still, name, price, Add to cart secondary); spec rows as a table with the row label column at 1280; differing values in `--ink` weight 500, equal values `--ink-muted`; "Show only differences" switch. At 360 the products become 2 visible columns with horizontal snap and the label as a row heading above each value pair.

#### Strap and size guide

- `/guide/straps-and-sizing`: Read mode, 64ch article with a table of lug widths per watch (tabular numerals), a case size explainer with a 1:1 scale diagram drawn in hairlines (SVG, `--rule-strong` and `--ink`), and "Find straps that fit" links that open `/c/straps` filtered by width.
- Product pages show "Lug width 20 mm" in specs and a "Fits this watch" rail; strap pages show "Fits these watches".

#### Wishlist

- Heart toggle top-right on cards (44px target, Solar heart linear, filled `--ink` when saved; no red), and next to Add to cart on the product page; guests get a sign-in prompt popover with "Sign in to save".
- `/account/wishlist`: the standard product grid with a quiet "Remove" under each card; empty state "Nothing saved yet" with a link to watches.

#### Order tracking and returns

- Order detail gains a vertical timeline: each checkpoint a 12px ring on a 1px `--rule-strong` line, done steps filled `--ink`, the current step a ring with the signal sweep (Sweep motion, static under reduced motion), future steps hollow `--ink-faint`; each row: status label, location, time (tabular). Carrier and tracking number with a copy button and an external "Track with UPS" quiet link. Exception events use `--warning` text with an icon.
- "Request a return" secondary button while `returnableUntil` is in the future, with the date shown ("Returnable until 8 Jan").
- Return flow `/orders/{number}/return`: one page with three ruled steps (items with quantity steppers, reason select plus optional note, review) and one primary "Submit return request"; confirmation shows the RT number and the next steps; `/account/returns` lists returns with status text (no pills) and a timeline of status changes.

#### Admin (Operate, density high)

- Sidebar groups: Overview (Dashboard, Analytics), Catalog (Products, Collections, Featured), Sales (Orders, Returns, Customers), Content (Reviews), Settings (Team, Audit log). Items an account cannot use are not shown (staff never see Team, Audit log or the refund action).
- Analytics: a range segmented control (30 days, 90 days, 12 months) with a 2px signal underline on the active range; a KPI row of six plain figures (label small muted, value h2 tabular, delta vs previous period as "+12.4%" in `--success` or `--danger` text with an arrow glyph, never coloured tiles); a revenue line chart (current period `--ink` 2px, previous period `--ink-faint` 1px dashed, signal dot on the latest point), orders bars, a top-products ranked table with inline bar marks in `--ink` at 20% alpha, a category mix as a horizontal stacked bar with direct labels. Charts follow the `dataviz` skill: hairline gridlines `--rule`, no chart borders, tooltips with tabular numbers, a table toggle for every chart.
- Tables (customers, returns, audit): 48px rows, hairline rules, sticky header, filters above as a single row of controls; row click opens a right-side detail panel at 1280 and a full page at 360.
- Audit log: a reverse-chronological list grouped by day; each row: time, actor, a sentence summary, entity link; expanding shows the `changes` diff as two columns (before struck-through `--ink-muted`, after `--ink`).
- Team: a list of staff and admins with role select and Remove; "Add team member" takes an existing customer email; the last-admin error is shown inline.
- Product editor image upload: a drop zone (1px dashed `--rule-strong`, radius 8) with a file button; uploads show a per-file progress line (signal sweep), then the thumbnail; reorder by drag with keyboard alternatives (Move up / Move down); alt text required per image.
- Refund dialog (admin only): amount prefilled to the refundable remainder, reason, the return to link; shows provider (Fake or Stripe test); confirm button reads "Refund $120.00".

#### Required states (additions)

| View | Loading | Empty | Error | Optimistic |
| --- | --- | --- | --- | --- |
| Account sections | Row skeletons | Addresses: "No saved addresses" + add | Inline field errors; `reauth_failed` under the password field | Preferences switches, wishlist hearts |
| Collections | Hero still + skeleton grid | - | 404 with links to all collections | - |
| Compare | Skeleton columns | "Pick two or three pieces to compare" + watches link | Retry | Tray adds instantly |
| Tracking | Timeline skeleton | "Not shipped yet" with the expected dispatch note | Retry | - |
| Returns | Row skeletons | "No returns" | `return_not_allowed` explained in place | - |
| Analytics | Chart-shaped skeletons | "No sales in this range" with range switch | Retry | Range switch keeps the last data dimmed while loading |
| Admin tables | Row skeletons | Contextual empty | Retry | Role changes and status moves roll back on error |

## 8. Non-Functional Requirements

- Performance: LCP < 2.5 s and INP < 200 ms on mid mobile for catalog and product pages; route JS < 180 KB gzip excluding the 3D chunk; API p95 < 150 ms for catalog reads on seed data.
- Security: Identity password hashing, lockout, rate limits per section 6.2, CSRF header guard, strict CORS (web origin only), security headers on nginx (CSP allowing Stripe's domains, HSTS outside dev, `X-Content-Type-Options`, `Referrer-Policy`), Stripe webhook signature verified, no secrets in the repo (`.env.example` only), server-side price and stock authority.
- Concurrency: stock reservation by conditional `UPDATE` (never read-then-write); idempotency claim by `INSERT ... ON CONFLICT DO NOTHING` on `idempotency_keys`; webhook dedupe by `stripe_events` primary key.
- Accessibility: WCAG 2.2 AA; keyboard path through browse, variant pick, cart, checkout; 3D viewer has a text description, keyboard rotate (arrow keys) and is skippable; focus visible everywhere; targets >= 44px.
- Observability: structured JSON logs with `traceId`, request logging, `/health` with DB check.
- Privacy: no analytics or third-party scripts besides Stripe; order access tokens are random 32 bytes and compared in constant time.
- Backups: out of scope for the sample (documented in README).
