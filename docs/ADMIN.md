# Store admin guide

This guide is for the people who run the Varno store: staff and admins.
It covers how to reach the admin, where the first accounts come from, what each role can do, how to give someone access, and a tour of every admin screen.

## Reach the admin

1. Start the stack: `docker compose up -d --build`.
2. Open the store at http://localhost:8088 and sign in with a staff or admin account.
3. Open the account menu (the person icon in the header) and choose **Store admin**, or go straight to http://localhost:8088/admin.

The **Store admin** link only appears for accounts with the `staff` or `admin` role.
A customer who opens `/admin` sees a "not allowed" page, and the API answers `403 forbidden`.

## Where the first accounts come from

The API seeds one admin and one staff account at startup, from environment variables.
Copy `.env.example` to `.env` and set your own values before the first start:

| Variable | Account |
| --- | --- |
| `SEED__ADMINEMAIL`, `SEED__ADMINPASSWORD` | The first admin |
| `SEED__STAFFEMAIL`, `SEED__STAFFPASSWORD` | The first staff member |
| `SEED__CUSTOMEREMAIL`, `SEED__CUSTOMERPASSWORD` | A demo customer with orders, a return and a wishlist |

`docker-compose.yml` carries local-only defaults (for example `admin@varno.test`) so a fresh clone runs without a `.env`.
Those defaults are placeholders for a laptop, not secrets: set real values in `.env` (which git ignores) for any shared or hosted environment, and never commit them.
Seeding only creates an account that does not exist yet; changing a variable later does not change an existing password.

## Roles

| Role | Can |
| --- | --- |
| `customer` | Shop, manage their own account, orders, returns, wishlist and reviews |
| `staff` | Everything in the admin except refunds, the team page and the audit log: dashboard and analytics, products and image uploads, collections and featured products, orders and shipping, returns, reviews, customers (read only) |
| `admin` | Everything staff can do, plus refunds, granting and removing staff and admin access, and the audit log |

Every change made by staff or admins, and every role change from the command line, is written to the audit log with who did it, when and what changed.

## Give someone access

The person first creates a normal customer account on the store.
Then an admin promotes them in one of two ways.

### From the admin

1. Sign in as an admin and open **Settings > Team**.
2. Choose **Add team member**, enter the account's email and pick `staff` or `admin`.
3. To remove access, choose **Remove**; the account goes back to `customer`.

The store always keeps at least one admin: removing or demoting the last admin is refused with `last_admin`.

### From the command line

Run these inside the API container:

```powershell
docker compose exec api dotnet Store.Api.dll users set-role --email person@example.com --role staff
```

```powershell
docker compose exec api dotnet Store.Api.dll users list-staff
```

`--role` takes `customer`, `staff` or `admin`.
The command exits with an error for an unknown email or role, refuses to demote the last admin, and writes an audit entry with the actor `cli`.

## Screen tour

Screenshots are taken from the local stack with the seeded demo data at 1280 px wide.

| Screen | What it is for |
| --- | --- |
| ![Dashboard](screenshots/admin/dashboard.png) Dashboard | Revenue and orders for the last 30 days, orders by status, low stock |
| ![Analytics](screenshots/admin/analytics.png) Analytics | Revenue, orders, average order value, refunds, return rate and new customers for 30 days, 90 days or 12 months, against the previous period |
| ![Products](screenshots/admin/products.png) Products | Search, edit details, variants, stock and images; uploads are converted to WebP |
| ![Collections](screenshots/admin/collections.png) Collections | Write the story, pick the hero product and order the products |
| ![Featured](screenshots/admin/featured.png) Featured | Choose and order up to 12 products for the home page |
| ![Orders](screenshots/admin/orders.png) Orders | Move orders through fulfilment, ship with a carrier and tracking number, add tracking events |
| ![Returns](screenshots/admin/returns.png) Returns | Approve or reject requests, mark items received (which restocks them) |
| ![Refund](screenshots/admin/refund.png) Refund (admin) | Refund all or part of an order, optionally linked to a return |
| ![Customers](screenshots/admin/customers.png) Customers | Look up a customer's orders, returns and addresses |
| ![Reviews](screenshots/admin/reviews.png) Reviews | Hide or publish reviews |
| ![Team](screenshots/admin/team.png) Team (admin) | Grant and remove staff and admin access |
| ![Audit log](screenshots/admin/audit.png) Audit log (admin) | Every staff and admin change, by day, with before and after values |

## Email

Order, shipping, return, refund and account emails go to Mailpit, a local mail catcher, instead of real inboxes.
Open http://localhost:8025 to read them.

## Payments and refunds

With `PAYMENTS__PROVIDER=fake` (the default), payments and refunds complete at once with test cards and no real money moves.
With `PAYMENTS__PROVIDER=stripe` and Stripe test-mode keys in `.env`, refunds go through Stripe's test mode on the order's payment.
