# Varno

See the exact watch you are buying.

Varno is a sample direct-to-consumer store for considered watches ($420-$1,450), straps ($45-$140), and cases and leather goods ($65-$240).
Turn it, light it and change its strap in 3D before you add it to your cart.
Free shipping over $250, 30-day returns, 2-year warranty.

Version: v1.0.0.

## Who it is for

Design-aware buyers, 28-45, choosing a first or second considered watch.
Today they decide from flat photos, YouTube reviews and forum wrist shots.
Those show one configuration, filmed by someone else.

## Value proposition

Every product is a 3D model in your browser.
Pick a finish, a dial or a strap and the model changes with you.
You see the watch you are about to buy, with the full price and plain terms up front.

## Screenshots

Placeholders until the launch capture is done.

![Home hero, the watch assembling from exploded parts](docs/screens/home-hero.png)
![Product page with the 3D viewer and variant picker](docs/screens/product-3d.png)
![Cart drawer](docs/screens/cart-drawer.png)
![Checkout with the reservation timer](docs/screens/checkout-timer.png)
![Order history with the status timeline](docs/screens/order-timeline.png)
![Admin dashboard](docs/screens/admin-dashboard.png)

## Features

### Shop

- Every product is a procedural 3D model (React Three Fiber) that follows the chosen finish, dial and strap.
- The hands show the visitor's local time, with a sweeping seconds hand.
- Product stills are rendered from the same models.
- The home page shows a watch assembling from exploded parts as you scroll, plus curated collections.
- Catalog by category: Watches, Straps, and Cases & leather.
- Search with filters for price, material, case size and in stock, plus sorting.
- Verified-buyer reviews, one per product per buyer, with a rating distribution.

### Buy

- Cart drawer with a guest cart that merges when you sign in.
- Checkout holds your stock for 15 minutes and shows a visible timer.
- Pay with the Stripe Payment Element in test mode, or with the built-in fake gateway.
- Order placement is idempotent, so a double click does not create a second order.
- Order confirmation, order history with a status timeline, and guest order links.
- Shipping is $12 standard, free at $250 and above, and $28 express.

### Run the store

- Admin dashboard with a 30-day revenue chart and low stock.
- Product and variant editor with a live 3D preview.
- Stock edits.
- Order status moves: paid, fulfilled, shipped, delivered, or cancelled with restock.
- Review moderation.

## Quick start

```bash
cp .env.example .env
docker compose up -d --build
```

- Web: http://localhost:8088
- API health: http://localhost:8080/health (the API is bound to 127.0.0.1)
- Migrations run automatically in the one-shot `migrate` service.
- Seeded dev users: the emails and passwords are in `.env.example` (the `SEED__*` values).
- .NET is not needed on the host.
- Backend build and test run in `mcr.microsoft.com/dotnet/sdk:10.0`, and the commands are in `.claude/studio.json`.

## Store admin

Staff and admins run the store at http://localhost:8088/admin, reachable from the **Store admin** link in the account menu once signed in with a `staff` or `admin` account.
The first admin and staff accounts are seeded from `SEED__ADMIN*` and `SEED__STAFF*` in `.env` (local defaults live in `docker-compose.yml`; never commit real values).
Admins grant access from **Settings > Team** or with `docker compose exec api dotnet Store.Api.dll users set-role --email <email> --role staff`.
Transactional email is caught by Mailpit at http://localhost:8025.
The full guide, with the role model and a screen tour, is in [docs/ADMIN.md](docs/ADMIN.md).

## Architecture

- Backend: ASP.NET Core 10 Minimal APIs.
- Data: EF Core 10 and PostgreSQL 17.
- Frontend: React 19 and TypeScript on Vite, with TanStack Query, Motion and React Three Fiber.
- Everything runs in Docker through `docker-compose.yml`.
- The web container serves the app on port 8088.
- The API listens on port 8080 on 127.0.0.1.
- The `migrate` service applies database migrations before the API starts.

## Testing

- Backend: xUnit with Testcontainers.
- Frontend unit tests: Vitest.
- End to end: Playwright.

```bash
cd frontend
npm test
npx playwright test
```

## Payments and test cards

Payments default to the fake gateway (`PAYMENTS__PROVIDER=fake`).
No Stripe account is needed to try the full checkout.

| Card number | Result |
| --- | --- |
| 4242 4242 4242 4242 | Succeeds |
| 4000 0000 0000 0002 | Declines |

To use Stripe test mode:

1. Set `PAYMENTS__PROVIDER=stripe` in `.env`.
2. Add the `STRIPE__*` test keys in `.env`.
3. Run `docker compose --profile stripe up -d` to start webhook forwarding.

## Honest limitations

- The 3D models are procedural stand-ins, not scans of real products.
- Varno is a sample store, so nothing here ships.
- Prices include tax in the sample, and a real launch would add tax calculation.
- Backups are out of scope for the sample.
