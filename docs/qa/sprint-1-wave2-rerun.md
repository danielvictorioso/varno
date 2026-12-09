# Sprint 1 Wave 2 rerun (dev c0c7938)

Result: FAIL (no P0; 3 P1 open).

## A. Round-1 P1 re-verification
- Add to cart opens drawer with the line: PASS (1280; drawer shows line, unit price no longer duplicated).
- Failed checkout submit focus to first invalid field, payment step scroll to top with focus on Payment heading: PASS.
- reservation_expired -> Start again lands on /cart: PASS.
- Off-token colours: PASS for css (no hex/rgb outside tokens.css, no 1100px). P2: frontend/src/lib/colors.ts holds swatch hex data.
- 768/1280/1920 layouts: PASS (768 collapsible summary, category 2/4/4 cols).
- Overlays spring (Overlay.tsx) and reduced-motion media rules present; emulated reduce removes drawer transform: PASS.
- "Black PVD" labels: PASS.
- X-Forwarded-For spoof: FAIL (P1). From the host, 12 logins with a spoofed header per request all return 401 (no 429); with no header the 11th is 429. Docker Desktop forwards host traffic from the bridge gateway 172.18.0.1, which sits inside the container /16 that Program.cs:38-52 adds to the trusted networks, so the header is honoured. Fix: trust only the web container address (or a configured CIDR), not the whole interface subnet.

## B. New items
1 lockout (5th wrong -> 423 account_locked), sign-out empty cart, guest merge sums (1+2=3): PASS (cap at 10 not exercised).
2 user B and wrong token -> not found, guest token link works: PASS.
3 360: menu trap/Escape/restore PASS; checkout focus keeps fields visible PASS (no scrollIntoView on focus, fields land flush at the bottom edge); sticky bar FAIL (P1 below); tap targets: see P2.
4 Slow API: skeletons shown, CLS 0.0008 category / 0 product; products aborted -> error + Try again recovers; cart POST aborted -> rollback + toast: PASS. Stage sweep loader not observed.
5 WebGL off (getContext returns null): still gallery, 0 canvas, 0 console errors: PASS.
6 Keyboard loop: skip link, focus rings on every stop, viewer arrow keys, Skip 3D viewer, drawer trap and restore: PASS (checkout by keyboard not walked, e2e covers pay).
7 Two tabs: FAIL (P1).
8 Frames: layoutId card to hero grows monotonic 266 -> 657 px, no jump; fly thumb arc runs but fades to near 0 opacity by the middle of the flight (P2).
9 Visual pass: no misalignment found; P2 notes below.
10 Zero console errors and zero non-intended 4xx on 12 pages at 1280 and 360; `npx playwright test` 3/3 pass.

## P1
- FE - frontend/src/features/cart/useCart.ts:37-51 - two tabs: remove a line in tab A, then change its quantity in tab B gets 404 "That cart line does not exist." toast, but the stale line stays on screen (rollback restores old cache, no invalidate). Fix: invalidate/refetch CART_KEY in onError/onSettled.
- FE - 360 product page: fixed .stickybar (706-780) covers the footer legal line "Prices in USD and include tax." at page bottom (688-748). Fix: bottom padding on the page when the bar is present.
- BE - Program.cs:38-52 - XFF spoof not blocked on Docker Desktop (see above).

## P2
- 360 tap targets under 44: footer "Cart" link 30 wide, PDP breadcrumb Home 38x38 and Watches 54x38, "Skip 3D viewer" 129x41.
- Checkout has no focus scrollIntoView, so on-screen keyboards can cover inputs.
- Walnut Display Box card render is cropped at the right edge; 3 item categories leave the right quarter of the 4-column grid empty.
- Fly-to-cart thumbnail fades out before it travels.
- lib/colors.ts raw hex swatch data (acceptable as data).
- Offline emulation (context.setOffline) leaves Add to cart disabled and pending with no toast until back online; abort-based failure gives rollback + toast. Real offline not confirmed.
