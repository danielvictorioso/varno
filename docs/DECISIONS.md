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
| D-018 | 2026-12-09 | QA runs only against an isolated compose project (`varno-qa`, own volume, ports 18080/18088, removed with its volume after the run). The dev database was cleaned in one transaction after a `pg_dump` backup in `.git/studio/`: 26 `@example.com` users, 17 QA products with 20 variants, 33 QA orders (including the QA-made orders on the seeded customer), 16 reviews and 373 QA or stale guest carts. The seeded admin and customer accounts and the owner's own account and order were kept | Keep QA on the dev stack and reseed after each run | Sprint 2 QA polluted the catalog the owner reviews (XSS probe names, "QA Item" products, wrong facets) and drained shared seed stock | Brain |
| D-019 | 2026-12-09 | Sprint 3 (v1.1.0) added at the owner's request: profile and settings, catalog depth, customer depth and admin depth; commerce depth (discount codes, regional tax) excluded; dev data keeps the owner's account; no hosted demo yet | Commerce depth; a hosted demo | Owner's choices after reviewing v1.0.0 | User |
| D-020 | 2026-12-09 | Roles `customer`, `staff`, `admin`: staff run the store day to day, admins alone refund, manage the team and read the audit log; promotion by a `users set-role` CLI in the api container or the admin Team page | Admin only; per-permission claims | Least privilege for refunds and access control without a permissions UI | Brain |
| D-021 | 2026-12-09 | Uploaded images are re-encoded to WebP and stored in a `media-data` Docker volume served by the API under `/media` | MinIO | One fewer service; the re-encode strips metadata and blocks polyglot files; the storage interface allows S3 later | Brain |
| D-022 | 2026-12-09 | Transactional email goes through an `email_outbox` table and a background dispatcher to Mailpit in compose | Send inline in the request | Mail never blocks or fails a checkout, retries survive restarts | Brain |
| D-023 | 2026-12-09 | `image` is nullable on cards, cart lines and order items; the UI shows a designed fallback, never a fabricated URL | Always return a placeholder URL | Admin-created products may have no still yet | Brain |
| D-024 | 2026-12-10 | Contract additions found by the admin frontend: `GET /admin/merchandising/featured`, `GET /admin/returns/{id}` and `featuredRank` on admin product rows; FE-3.7 added watch complications (chronograph, GMT, moonphase, small seconds, date) as a `complication` model param so every watch renders as named | Client-side workarounds (paging returns, reading the storefront sort) | Workarounds hid draft featured products and scanned pages; a "Chrono" without registers misrepresents the product | Brain |
| D-025 | 2026-12-10 | Analytics returns `previousSeries` aligned bucket by bucket to `revenueSeries` (same length, the prior period's buckets); refund emails never show the staff reason (internal), only the amount and what happens next | A flat previous-average line; showing the reason | The flat line read as a target (QA P1-6); the reason field is written for staff (QA P1-8) | Brain |
| D-026 | 2026-12-10 | Npgsql GSS encryption is disabled unless a connection string asks for it, and the runtime images no longer ship `krb5-libs`; the api restarts on failure and keeps native crash reports in the `api-crash` volume; per-IP rate limits are compose settings that only the isolated QA stack raises | Keeping Npgsql's default GSS probe; lowering Playwright workers | A crash report showed the api segfaulting in `UnixNegotiateAuthenticationPal` under `NpgsqlConnector.GSSEncrypt` when the pool grew under 8 parallel browsers; the store uses password auth on a private network. The parallel browsers share one IP, so the QA stack hit the 30 per minute cart limit | Brain |

## Retro Notes

<!-- After each sprint: what went well, what broke (QA failures, agy fallbacks, merge conflicts), what to change. -->

### Retro - v1.0.0 (2026-12-09)

Shipped: search with facets, reviews, admin (summary, products with ETag concurrency, orders, moderation), home 3D hero, motion and a11y polish, Sprint 1 render carry-over, launch copy and a 72 s launch film.
Released `eac3c74` tag `v1.0.0`; every Pre-Promotion gate passed (CI skipped: no remote).

What went well:
- The backend resume from a stopped builder's uncommitted work finished in one pass (181 then 186 tests, zero warnings).
- Splitting the frontend wave into two builders on disjoint folders (storefront in the checkout, admin in a git worktree) roughly halved wall time with one trivial tracker conflict.
- QA round 1 found 4 P1s and 17 P2s; one fix round cleared every P1 and most P2s; the rerun and the smoke pass were clean.

What broke:
- Three of five builder runs hit the 120-turn limit (multi-ticket frontend waves) and needed a resume; one more was stopped by the usage limit. Nothing was lost because each resume started with a WIP commit.
- Agent worktrees live under `.claude/worktrees/` inside the repo and showed as untracked, a gitlink risk for `git add -A`; now ignored.
- The permission classifier denied the QA runner's branch, commit and `docker compose down`; the user approved the brain doing them. `merge-to-dev.ps1` refuses any untracked file, so untracked QA reports blocked merges until they were committed.
- The card reveal never played: a route-level `AnimatePresence initial={false}` disables every descendant `initial`. Only frame sampling in QA caught it.
- The e2e suite drained shared seed stock (Harbor 39 sold out) and coupled runs through the cart rate limit; fixed with a restocking global setup.
- agy was barely used: builders wrote tests directly, and the security audit's first model run failed with no output (the rerun on the default model was clean).
- Mobile LCP was only measured under emulation (no Lighthouse installed); product pages meet 2.5 s, home and search do not (D-016).

Estimates vs actuals: Sprint 2 planned 1 backend, 1 frontend, 1 QA and 1 fix worker; it took 2 backend-or-fix-adjacent, 2 frontend, 2 fix, 1 media and 3 QA runs.

Token split (Claude workers from `.git/studio/worker-usage.jsonl`; agy runs on its own quota):
- Sprint 0: researcher 87.7k, builder 188.5k.
- Sprint 1: builder 1,030.0k, qa-runner 303.7k.
- Sprint 2: builder 1,181.0k (backend 148.8k, storefront 310.7k, admin 279.8k, fixes 275.3k, media 166.4k), qa-runner 464.7k; agy copy 199.0k (not Claude).
- Total Claude worker tokens: about 3.26M.
- Brain: not measured cumulatively; this session's context reached about 244k tokens at release, and earlier brain sessions were not metered.
- No all-Opus baseline was run, so the saving versus the old setup is not measured; the ledger only shows where the work went.


### Retro - v1.1.0 (2026-12-10)

Shipped: account area (profile, security, addresses, preferences, delete), catalog depth (collections, compare, strap and size guide, wishlist), customer care (order tracking, returns, emails), staff admin (analytics, customers, collections, featured, refunds, team, audit log), a staff guide with a 15-screen admin tour, and an 88 s launch film with a 45 s vertical cut.
Released `220a27f` tag `v1.1.0`; every Pre-Promotion gate passed, CI on staging and main green.
The repo is public on GitHub, with history rewritten so no personal name or email is in it.

What went well:
- Splitting Wave 1 into small builders (at most 3 tickets each, four in worktrees) kept every builder under its turn limit except the film.
- The isolated QA stack (`scripts/qa-stack.ps1`) kept every QA user, order and cart out of the dev database.
- Wave 2 found 8 P1s; two fix rounds and a rerun cleared all of them, and the final QA passed with 2 P2s.
- The voiceover was recorded once, line by line, so the film could be re-timed and re-rendered without new API calls.

What broke:
- "Flaky" 8-worker e2e runs hid four real faults: the api segfaulted when Npgsql's GSS probe loaded Kerberos on Alpine, cart remove raced quantity updates into a 500, all browsers shared one per-IP rate limit, and `Date.now()` test data collided (D-026).
- The remaining 1-3 s stalls were the Docker VM itself: a static file through nginx stalled at the same instants as the api, and Postgres waited on WAL fsync.
- The film builder hit the 120-turn limit once; the resume from its WIP state finished the job.
- The first release run failed the fresh-DB check because the dev stack's Mailpit held port 8025; stopping the dev stack (keeping its volume) fixed it.
- A builder pushed a `wip:` commit to dev, which also swept in the voice files; the content was right but the message is not.
- The permission classifier blocked editing the global `studio-qa` skill from this session, so that change waits for the user.

Open P2 and polish items: the 9:16 film cut crops the store nav at the left edge in two scenes and shows soft ghost panels behind the captions.

Token split (Claude workers from `.git/studio/worker-usage.jsonl`; agy runs on its own quota):
- Sprint 3: 21 worker runs, about 3.73M tokens: builders 3.16M (backend 0.75M, frontend 1.38M, fixes 0.66M, media 0.36M), qa-runner 0.47M, researcher 0.10M.
- Brain: not metered; this session was compacted several times.
