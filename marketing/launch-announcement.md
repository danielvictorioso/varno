# Varno v1.0.0 is live

## Launch post

**See the exact watch you are buying.**

Buying a considered watch online usually means guessing.
You get flat photos of one configuration.
You watch a YouTube review of a different strap.
You scroll a forum for a wrist shot in the right finish.
Then you decide, and hope.

Varno is a sample store built to fix that part.
Every product is a 3D model in your browser.
Turn it, light it and change its strap in 3D before you add it to your cart.
Pick a finish, a dial or a strap and the model follows your choice.
The hands show your local time, and the seconds hand sweeps.

The store sells watches from $420 to $1,450, straps from $45 to $140, and cases and leather goods from $65 to $240.
Free shipping over $250, 30-day returns, 2-year warranty.

Here is what v1.0.0 includes:

- A home page where a watch assembles from exploded parts as you scroll.
- Catalog by category, with search, filters for price, material, case size and in stock, and sorting.
- A cart drawer with a guest cart that merges when you sign in.
- Checkout that holds your stock for 15 minutes, with a visible timer.
- Stripe Payment Element in test mode, or a built-in fake gateway with test cards.
- Order confirmation, order history with a status timeline, and guest order links.
- Verified-buyer reviews with a rating distribution.
- An admin dashboard with a 30-day revenue chart, low stock, a product editor with live 3D preview, order status moves and review moderation.

One honest note.
The models are procedural stand-ins, not scans of real products.
A real label would bring its own CAD models.
Varno is a sample, so nothing ships and prices include tax.

It runs on ASP.NET Core 10, PostgreSQL 17 and React 19, and everything runs in Docker.
Two commands start it:

```bash
cp .env.example .env
docker compose up -d --build
```

Then open http://localhost:8088 and shop watches.

## Social variants

### X

See the exact watch you are buying.
Varno is a sample watch store where every product is a 3D model.
Turn it, light it and change its strap before you add it to your cart.
Models are procedural stand-ins, not scans.
Runs in Docker with two commands.

### LinkedIn

We shipped Varno v1.0.0, a sample store for considered watches.
The idea is simple: show the exact configuration before the buyer commits.
Every product is a React Three Fiber model that follows the chosen finish, dial and strap.
Behind it sit checkout with a 15-minute stock reservation, idempotent order placement, order tracking and an admin dashboard.
The stack is ASP.NET Core 10, PostgreSQL 17 and React 19, all in Docker.
The 3D models are procedural stand-ins, not scans, and the store is a sample.

### Reddit (r/Watches, build log)

**Build log: I made a watch store where you can swap the strap in 3D before you buy**

I got tired of deciding from one flat photo and a forum wrist shot.
So I built a sample store where the model follows your finish, dial and strap.
The hands show your local time, and the seconds hand sweeps.
The watches are procedural models I generate in code, so they are stand-ins, not scans of real pieces.
This is a sample store, so you cannot buy anything.
It is built with React Three Fiber, and the code runs locally in Docker.
I would like to hear what you would want to inspect on a product page that a 3D model should show.
