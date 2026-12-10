# Autonomous Product Studio - Project Rules

## Auto-trigger

- When the user says "I have an idea..." (with or without `@IDEA.md`) or runs `/idea-to-ship`, load the `idea-to-ship` skill and enter Phase 1 (Grill & Stack Lock).
  Write no code until the locked vision is confirmed.
- If `docs/SPRINT_TRACKER.md` has an unfinished sprint, `/idea-to-ship resume` picks up at the first unchecked ticket or the next wave.

## How the studio runs

- Hybrid: this session is the brain (grill, stack, contract, design, Locked Specs, triage, releases) and loads `studio-gtm`, `studio-release` and `studio-media` itself.
  Build, QA and research go to the Sonnet workers `studio-builder`, `studio-qa-runner` and `studio-researcher`, each from a self-contained brief; they load `studio-backend`, `studio-frontend`, `studio-qa` and `studio-agy`.
- The stack is this project's own, set in `IDEA.md` or the grill and recorded in `docs/02-system-design.md`; everything runs in Docker.
- Mechanical work (tests, CRUD, boilerplate, docs, audits) goes to parallel Gemini jobs through `studio-agy`; architecture, integration and review stay here.
- Before any build, `docs/02-system-design.md` locks the **Strict API & Schema Contract** and the **Visual Craft & Interaction Spec**.

## Stack (this project: Varno)

- Backend: C# ASP.NET Core 10 Minimal APIs in `backend/` (`Store.slnx`), EF Core 10 + Npgsql, EF Core migrations in `backend/src/Store.Api/Migrations`, xUnit + Testcontainers.
- Frontend: React 19 + TypeScript on Vite in `frontend/`, TanStack Query, React Router, Motion, React Three Fiber + drei.
- Data: PostgreSQL 17. Payments: Stripe test mode or the Fake gateway (`PAYMENTS__PROVIDER`).
- .NET is not on the host: every dotnet command runs in `mcr.microsoft.com/dotnet/sdk:10.0` with `backend/` mounted (exact forms in `.claude/studio.json`).
- Run everything: `docker compose up -d --build` -> web http://localhost:8088, api http://localhost:8080; migrations run in the one-shot `migrate` service (`efbundle`).

## Sprint rule

- Default: 2 full-spec vertical sprints - Sprint 1 `v0.5.0` (core engine and design system, live on `main`), Sprint 2 `v1.0.0` (100% of the spec, polish, edge cases, launch assets).
  Approved features are rescheduled, never dropped.
- Each sprint: Wave 1 build (backend, then frontend, plus launch copy in the final sprint); Wave 2 `studio-qa` (Gemini audits + Playwright at 1280px and 360px); fix every FAIL, P0 and P1; then `studio-release` releases without pausing for approval.
- QA never touches the dev stack or its database.
  Every `studio-qa-runner` brief starts an isolated compose project with `pwsh -NoProfile -File scripts/qa-stack.ps1 up` (project `varno-qa`, its own volume, web http://localhost:18088, api http://localhost:18080) and ends with `scripts/qa-stack.ps1 down`, which removes that volume.
  Playwright runs with `E2E_BASE_URL=http://localhost:18088`; QA-created users, products and orders must never reach the dev volume `varno_db-data`.
- A sprint is `[x] DONE` only when `git log main -n 1` shows its release merge and its tag exists.
- Updating `docs/SPRINT_TRACKER.md` syncs the Notion board through the `PostToolUse` hook; every Sprint Receipt includes the URL from `.claude/.notion-tracker.json`.

## Context rule

- Compact at the three checkpoints in `idea-to-ship` (after Sprint 0, after Wave 1, after each release).
  Every Sprint Receipt ends with: `/compact focus on docs/SPRINT_TRACKER.md, docs/02-system-design.md, PLAYBOOK.md, and the next sprint tickets`
- Tick tracker checkboxes as tickets land, so compaction loses nothing.

## Git

Flow: `feature/*`, `fix/*`, `chore/*` -> `dev` -> `staging` -> `main`.

- Merge branches into `dev` with `pwsh -NoProfile -File ~/.claude/studio/scripts/merge-to-dev.ps1`.
- `staging`, `main` and tags are written only by `~/.claude/studio/scripts/promote.ps1` (`baseline`, `qa-pass`, `staging`, `main`), which runs the QA and Pre-Promotion gates.
  The PreToolUse hook in `.claude/settings.json` blocks direct git writes to them.
- Gate commands for this repo live in `.claude/studio.json`.

## Where things live

- `IDEA.md` - the raw idea.
- `docs/01-gtm-brief.md` - GTM brief and sprint phasing.
- `docs/02-system-design.md` - full spec, flows, ERD, API & Schema Contract, Visual Craft & Interaction Spec.
- `docs/SPRINT_TRACKER.md` - sprints, tagged tickets (`[BE]`, `[FE]`, `[QA]`, `[GTM]`), done marks.
- `docs/DECISIONS.md` - decision log.
- `~/.claude/PLAYBOOK.md` - global standards; `~/.claude/skills/studio-*` - the roles; `~/.claude/studio/scripts/` - the gate and agy scripts.
- `.claude/.template-version` - the playbook version this template was last synced with.
