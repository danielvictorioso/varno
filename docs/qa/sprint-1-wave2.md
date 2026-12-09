# Sprint 1 Wave 2 QA (dev d46de28)

Result: FAIL (no P0 found; P1 items below must be fixed before promote).
Screenshots: docs/qa/shots (the first four from the run, home/pdp/drawer, were reverted by the audit runner and not retaken).

## P1
- FE - frontend/src/routes/product/ProductPage.tsx:46-55 - add to cart never opens the drawer (UF-02 expects it); only the fly thumbnail and header count change. Fix: call openDrawer in onSuccess.
- FE - checkout form: failed submit (400 field errors) leaves focus on body and scrolls to the button; errors are above the fold. Fix: focus first invalid field or an error summary.
- FE - checkout: switching to the payment step keeps the old scroll position (timer and heading off screen).
- BE - backend/src/Store.Api/Program.cs:35 (sec): KnownProxies/KnownIPNetworks cleared while api port 8080 is published, so X-Forwarded-For can be spoofed to bypass per-IP rate limits.
- FE (ux) - off-token colours: #263043 primitives.css:56, #fbe1d5 shadow pages.css:1021, footer hex values shell.css:143-190, skeleton #f0f1ef primitives.css:252, stage loading rgba white pages.css:329 and pill radius.
- FE (ux) - breakpoints at 1100px instead of 768/1280 (pages.css:130, 266, 288); no prefers-reduced-motion fallback for toast, btn:active, stickybar, card hover; overlays use CSS keyframes not the Panel spring.
- FE - Variant radio labels show "Black pvd" on the PDP but "Black PVD" in cart and orders.

## P2
- Cart stepper at max (10) or at stock cap only nudges (motion only, no text or announcement, nothing under reduced motion); no PATCH is sent so out_of_stock inline path was not exercised from the UI.
- Cart drawer line shows the unit price twice ($890 right and under the variant).
- Checkout errors leak limits ("is required (up to 120 characters)"); card field does not group digits though the placeholder does; "Start again" after reservation expiry clears the form and stays on /checkout (spec says back to cart); out_of_stock banner names "Harbor 39" without the variant.
- Register hint says "letters and numbers" but the rule is any two classes.
- Account H1 with an 80-char name is clamped mid-word with no ellipsis (5 lines); confirmation shows country code "US".
- 360: header and footer links are 41px tall (under 44); no horizontal scroll on any walked page (scrollWidth 350 to 360).
- THREE.Clock deprecation warning in console on the PDP.
- sec P2: CartService.cs:184 merge race on concurrent logins.
- ux P2: pill radius, 11px cart-count font, swatch inset shadow, wide card in grid, quiet buttons under 44px wide.
- Product grid and card art: not judged individually (strap/case stills looked acceptable at card size in home screenshot; wallet and display box render crops tight).

## Verified OK
Unknown API route and unknown product give RFC 7807; CSRF header enforced (403); text/plain gives 415; cart_limit at 10, out_of_stock with available, cross-cart line id gives 404; checkout idempotency (concurrent same key gives one order, other two 409 idempotency_in_flight; different body gives idempotency_conflict); double click Pay gives one payment and one order; decline then 4242 pays; price_changed banner with form retained and cart re-priced, retry succeeds; reservation_expired shown (sweeper moved order to expired and released stock); out_of_stock banner; reload on payment step resumes the same order; order token wrong or missing 404, orders list 401 for guests; password policy 12-128 and two classes; email_taken case-insensitive; guest cart merged on register; owner order detail works.

## Audits
sec: 1 P1 and 1 P2 confirmed, 0 dropped (Program.cs:35 read and confirmed).
ux: 9 P1 and 5 P2 reported; spot-confirmed pages.css:1021, primitives.css:56, 1100px breakpoints; the rest unverified.
Note: the audit runner reverted untracked files created during the run (screenshots), so commit or move artifacts out of the tree before running audits.

## Not walked
Sign-in lockout (5 wrong passwords), sign out and fresh cart, guest-to-seeded-customer merge, user B vs user A order, 360 interaction checks (sticky bar, menu focus trap, keyboard over inputs), Slow 3G, blocked-API retry, offline add, WebGL disabled, reduced motion emulation, keyboard-only loop, two-tab cart conflict, layoutId card to hero transition and fly arc frames, 3D chunk size (npm run build), detailed console and network zero-error check (only 400/402/404 expected API errors seen).
