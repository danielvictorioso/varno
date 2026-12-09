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

## Retro Notes

<!-- After each sprint: what went well, what broke (QA failures, agy fallbacks, merge conflicts), what to change. -->
