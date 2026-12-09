# Decision Log

Record every locked decision and every significant change of course.
Phase 5 (Retro Sync) distills these into `~/.claude/PLAYBOOK.md`.

| # | Date | Decision | Alternatives considered | Reason | Decided by |
| --- | --- | --- | --- | --- | --- |
| D-001 | 2026-12-09 | Stack: ASP.NET Core 10 Minimal APIs, EF Core + Npgsql with EF Core migrations, PostgreSQL 17, React 19 + TS on Vite, Motion, React Three Fiber, all in Docker | Python/FastAPI, Node | User asked for C# backend and React TS frontend in Docker | User |
| D-002 | 2026-12-09 | .NET runs only in `mcr.microsoft.com/dotnet/sdk:10.0` containers; the host has Docker and Node only | Install .NET on host | Isolation; identical commands for gate, CI and workers | Brain |
| D-003 | 2026-12-09 | Catalog: watches and accessories; store name Varno | Audio objects, home goods | User chose watches; Varno had no conflict in a web search (trademark check still needed) | User, brain |
| D-004 | 2026-12-09 | Scope: accounts + order history, search/filters/sort, verified reviews, admin dashboard; wishlist not included | Wishlist | User selection | User |
| D-005 | 2026-12-09 | Payments via `IPaymentGateway`: Stripe test mode, plus a Fake gateway for tests and key-less local runs, labelled in the UI | Stripe only | QA and CI must complete checkout without a Stripe key | Brain |
| D-006 | 2026-12-09 | Sprint split: buy loop first (S1), search/reviews/admin/home hero/polish (S2) | Admin first | User selection | User |
| D-007 | 2026-12-09 | Stock reserved for 15 minutes at checkout by conditional UPDATE; sweeper releases expired; guest carts merge on sign-in; idempotent checkout | Decrement at payment only | No oversell under concurrency | User approved defaults |
| D-008 | 2026-12-09 | 3D models are procedural (R3F code from product and variant params); stills are rendered from the same models | Licensed GLB files, stock photos | No licensing risk; the viewer follows every variant exactly; honest stand-ins | Brain |
| D-009 | 2026-12-09 | Visual direction "the instrument": mineral ground, graphite-navy ink, Archivo variable, signal orange only on live/moving things | Dark + gold + Cormorant (ui-ux-pro-max), navy + orange CTA (dealer) | Avoids the generic luxury default; one bold motif (the sweep) | Brain (design-director) |
| D-010 | 2026-12-09 | Forwarded headers trusted only from the `web` proxy (resolved by DNS) plus configured CIDRs; api port bound to 127.0.0.1; no fixed compose subnet | Trust all proxies; own-subnet trust; fixed compose IP | QA showed XFF spoofing bypassed per-IP rate limits, and own-subnet trust still admitted the Docker bridge gateway; a fixed subnet collides with the gate's second compose project | Brain |
| D-011 | 2026-12-09 | Checkout Idempotency-Key replays stored 4xx too; the client generates a fresh key after any 4xx | Replay 2xx only | Standard replay semantics; the client owns retry intent | Brain |
| D-012 | 2026-12-09 | Sprint 1 P2 findings moved to Sprint 2 ticket FE-2.6 (render craft for the leather roll and bracelet, cart grid fill, minor copy) after three render rounds | A fourth render round in Sprint 1 | Studio rule: stop after 3 rounds on one issue; watches meet the bar | Brain |
| D-013 | 2026-12-09 | Admin product edits use optimistic concurrency via `ETag`/`If-Match` on the row `xmin`, new error code `concurrent_edit` (409); search with `q` and no `sort` orders by text rank | Version field in the body; last write wins | The contract required a 409 on concurrent edit but gave the client no way to send a version | Brain |
| D-014 | 2026-12-09 | The 250 KB gzip budget applies to the shared 3D viewer chunk (246 KB); the home hero's GSAP + ScrollTrigger chunk (45 KB) is a separate lazy chunk loaded only on home after first paint | Drop GSAP and scrub the scene with a scroll listener | Spec 7.3 assigns the hero scroll to GSAP; it does not block LCP since the hero shows the still first | Brain |
| D-015 | 2026-12-09 | Admin renders outside the storefront shell through an early return in `App.tsx` for `/admin*`, in its own lazy chunk (16 KB gzip) | A nested route inside the shell | Admin has its own sidebar layout; keeps the shell and its cart queries off admin pages | Brain |
| D-016 | 2026-12-09 | Ship v1.0.0 with emulated mobile LCP at 2.3-2.4 s on product pages and 2.8-3.2 s on home and search (1.6 Mbps, 150 ms, 4x CPU, no Lighthouse run); `public/early.js` preloads the first still; a smaller entry chunk (Motion `LazyMotion`) is the logged follow-up | Block the release on a cross-cutting bundle refactor | Product pages meet the budget; the rest is an emulated figure, not field data, and the fix touches every animated component | Brain |
| D-017 | 2026-12-09 | v1.0.0 ships with these P2s open (docs/qa/sprint-2-wave2.md and -rerun.md): filters replace history by design (P2-1); Pay disabled without a stated reason (CheckoutPage.tsx:127); `early.js` repeats the product fetch on a 404 slug (two console 404s); review titles are h4 under h2; admin Kind is free text, not a select; a THREE.Clock deprecation warning from the 3D stack; emulated LCP per D-016 | Another fix and QA round before release | Studio rule: P2 items in the final sprint go to the decision log; zero P0/P1 open after the rerun | Brain |

## Retro Notes

<!-- After each sprint: what went well, what broke (QA failures, agy fallbacks, merge conflicts), what to change. -->
