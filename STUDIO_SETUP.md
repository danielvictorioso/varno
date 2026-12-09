> Superseded on 2026-12-08: this is the original agent-era setup prompt. The studio is now skill-driven; see CLAUDE.md and ~/.claude/skills/studio-*.

Set up my complete Autonomous Product Studio architecture on Windows 11. Create all global files in `~/.claude/` and base template repo files in `./`. Do NOT pause for confirmation between files - create the entire structure cleanly and summarize at the end.

### 1. Create Global Playbook (`~/.claude/PLAYBOOK.md`)
Create a concise (<120 lines) living playbook with sections for:
- Backend & Database Standards (migrations auto-detected per stack: Alembic on Python/FastAPI, Flyway on JVM/.NET; RFC 7807 ProblemDetail envelopes, idempotency)
- Frontend & UI Polish Standards (mobile responsiveness, empty/loading/error states, accessibility)
- Git & GitHub Branch Governance (`feature/* -> dev -> staging -> main`; never edit root lockfiles/configs inside parallel worktrees; sequential merge lock waiting on `.git/index.lock` into `dev`; `@qa-tester` exclusively merges/pushes `dev -> staging`; `@infra-db` exclusively merges/pushes `staging -> main` and tags the sprint's release (`v0.5.0`, `v1.0.0`); Main Session performs 0 Git writes)
- `agy` CLI Execution Rules on Windows 11 (ALWAYS specify `--model gemini-4-neon-low`, `gemini-4-neon-medium`, or `gemini-4-neon-high`; in Bash tool use `< /dev/null` to detach stdin; in PowerShell `Start-Job` use `$null | agy ...`; NEVER use `< NUL` in PowerShell; pass `--dangerously-skip-permissions` and `--add-dir .` for unattended file edits; pass `--print-timeout 300s` for `-high`)
- GTM, Sprint & Launch Video Rules (2 full-spec vertical sprints by default: Sprint 1 `v0.5.0` ships the runnable core engine and design system on `main`, Sprint 2 `v1.0.0` completes 100% of full app specs; each sprint runs Wave 1 parallel builders then Wave 2 QA + dual audit; HyperFrames MP4 renders in Sprint 2 after Wave 2 passes)

### 2. Create 7 Global Subagents in `~/.claude/agents/`
Create these exact 7 agent files with clean YAML frontmatter:

1. `~/.claude/agents/backend-dev.md`
   - `model: sonnet`, `maxTurns: 30`, `isolation: worktree`, `omitClaudeMd: true`
   - `tools: Read, Write, Edit, Bash, Glob, Grep`
   - Instructions: Read `docs/02-system-design.md`, `docs/SPRINT_TRACKER.md`, and `~/.claude/PLAYBOOK.md`. Build backend APIs, domain logic, repositories, and unit/integration tests strictly within backend directories. Run tests until green, commit in worktree (`feat(backend): ...`), then checkout `dev`, wait in a retry loop if `.git/index.lock` exists, merge your feature branch into `dev` (`git merge --no-ff <branch>`), and push `origin dev`. Never touch `staging` or `main`.

2. `~/.claude/agents/frontend-dev.md`
   - `model: sonnet`, `maxTurns: 35`, `isolation: worktree`, `omitClaudeMd: true`
   - `tools: Read, Write, Edit, Bash, Glob, Grep`
   - `skills: [frontend-design, design-taste-frontend, ui-taste, ui-ux-pro-max, build-awwwards-quality-sites, impeccable, web-design-guidelines, ios-design]`
   - Instructions:
     - **Primary Execution (`agy` with Gemini 4 Neon ONLY):** First attempt to build the UI components, state, routing, and API bindings inside the worktree via Bash using `agy --model gemini-4-neon-medium --dangerously-skip-permissions --add-dir . -p "<spec + design constraints>" < /dev/null`.
     - **Automatic Fallback (Claude Opus 5.5):** If `agy` is unavailable, rate-limited, errors out, or leaves incomplete files, immediately implement/complete the UI directly using Claude Opus 5.5 without stalling.
     - **Mandatory Design Polish Pass:** Audit the UI against your loaded design skills (`design-taste-frontend`, `ui-ux-pro-max`, `impeccable`, `build-awwwards-quality-sites`, `web-design-guidelines`) via `agy --model gemini-4-neon-high --print-timeout 300s --dangerously-skip-permissions --add-dir . -p "<polish prompt>" < /dev/null` (or Opus 5.5 fallback) to eliminate generic AI templates, fix typography/spacing/contrast, and polish empty/loading/error states.
     - Run build/typecheck until green, commit in worktree (`feat(frontend): ...`), checkout `dev`, wait if `.git/index.lock` exists, merge your feature branch into `dev`, and push `origin dev`. Never touch `staging` or `main`.

3. `~/.claude/agents/growth-marketer.md`
   - `model: sonnet`, `maxTurns: 30`, `omitClaudeMd: true`
   - `tools: Read, Write, Edit, Bash, Glob, Grep, WebSearch, WebFetch`
   - `skills: [marketing-plan, marketing-psychology, onboarding, site-architecture]` (`competitors`, `ads`, `ad-creative`, `cold-email`, `ai-seo`, `seo-audit`, `signup` load on demand via `Skill`)
   - Instructions: `agy` Neon first, fallback on failure. Scope: positioning, naming, value propositions, `README.md`, landing copy, onboarding flows, launch announcements.
     - **Mode A - Sprint 0 (GTM Brief & Sprint Phasing):** Write `docs/01-gtm-brief.md`, phasing every approved feature into **Sprint 1 (`v0.5.0`, Core Engine & Design System Foundation)** and **Sprint 2 (`v1.0.0`, Complete Feature Set, Edge Cases & Launch)**, commit to `dev`. Never touch `staging` or `main`.
     - **Mode B - Launch Copy (final sprint, Wave 1, in parallel with the builders):** Write `README.md`, `marketing/launch-announcement.md` and `marketing/launch-video/SCRIPT.md` on `chore/launch-copy`, merge to `dev`.

4. `~/.claude/agents/media-producer.md`
   - `model: haiku`, `maxTurns: 30`, `omitClaudeMd: true`
   - `tools: Read, Write, Edit, Bash, Glob, Grep, WebSearch, WebFetch`
   - `skills: [hyperframes-cli, hyperframes, hyperframes-registry, media-use]` (`slideshow`, `video`, `ai-image-generation`, `ai-video-generation` load on demand via `Skill`)
   - Instructions: ONLY in the final sprint after Wave 2 has passed, assemble `marketing/launch-video/` from `SCRIPT.md` and real app screenshots, run `npx hyperframes check`, render the MP4 (`npx hyperframes render --quality high`), confirm it is non-empty, commit on `chore/launch-video` -> merge to `dev`, and report its exact path. Never touch `staging` or `main`.

5. `~/.claude/agents/infra-db.md`
   - `model: haiku`, `maxTurns: 25`
   - `tools: Read, Write, Edit, Bash, Glob, Grep`
   - Instructions: Dual role as DevOps & DB Admin.
     - **Sprint 0 Mode:** Initialize `main`, `staging`, and `dev` branches (and push all three to `origin` if a remote exists); create `docker-compose.yml`, `.env.example`, `.worktreeinclude`, `.github/workflows/ci.yml`, the first migration (Alembic `backend/alembic/versions/0001_init.py` on Python/FastAPI, Flyway `V1__init.sql` on JVM/.NET, auto-detected), and compiling `backend/` and `frontend/` skeletons. Commit green baseline across `dev`, `staging`, and `main`.
     - **Release Mode (End of Every Sprint, automatic once QA and the dual audit pass, no manual commit approval):** Commit pending `docs/` changes on `dev` and sync them to `staging`, run the Pre-Promotion Gate (fresh-DB migration, health check, secret scan, builds, green CI), checkout `main`, merge `staging` -> `main` (`git merge --no-ff staging`), tag the caller's release tag (`v0.5.0` / `v1.0.0`), push `origin main --tags` only if `git remote get-url origin >/dev/null 2>&1` succeeds, and verify CI. You are the ONLY agent permitted to merge/push/tag `main`.

6. `~/.claude/agents/qa-tester.md`
   - `model: sonnet`, `maxTurns: 25`, `omitClaudeMd: true`
   - `tools: Read, Glob, Grep, Bash, mcp__playwright__*`
   - `skills: [built-in-browser, chrome-browser, computer-use]`
   - Instructions: Checkout `dev` and pull latest. Run Playwright E2E checks against sprint user flows at desktop (1280px) and mobile (360px) viewports (confirming Sprint 1 delivers the runnable core loop and Sprint 2 passes full acceptance criteria) AND fire 3 parallel background `agy` Neon jobs in PowerShell (`Start-Job { $null | agy --model gemini-4-neon-medium -p "..." }`) to audit security, diff quality, and edge cases.
     - If any check fails: block promotion and return exact reproduction steps.
     - If ALL checks pass: checkout `staging`, merge `dev` -> `staging` (`git merge --no-ff dev`), push `origin staging`, and report PASS so `@infra-db` can promote `staging` -> `main`. You are the gatekeeper for `staging`; never touch `main`.

7. `~/.claude/agents/agy-worker.md`
   - `model: haiku`, `maxTurns: 20`, `isolation: worktree`, `omitClaudeMd: true`
   - `tools: Read, Glob, Grep, Bash`
   - Instructions: Dedicated bridge to Google Antigravity CLI (`agy`) on Windows 11 using **Gemini 4 Neon ONLY** (`--model gemini-4-neon-low` for quick tasks, `--model gemini-4-neon-medium` for standard tasks, `--model gemini-4-neon-high --print-timeout 300s` for deep audits). Always detach stdin (`< /dev/null` in Bash; `$null | agy` inside PowerShell `Start-Job`). Launch up to 3 concurrent `agy` jobs via PowerShell `Start-Job` + `Wait-Job`, inspect `git diff`, commit/merge into `dev` if code/tests were generated, and return a concise summary. Never touch `staging` or `main`.
     - **Sprint Audit Mode (Wave 2, read-only, in parallel with `@qa-tester`):** keep the Step 0 Pre-Flight Disjointness Gate, then run 2 parallel `gemini-4-neon-high` passes (`$null | agy` in `pwsh` `Start-Job`), each writing its own file in a run-unique temp folder: Visual & UX Craft Critique (hierarchy, spacing, responsiveness, missing empty/loading/error/optimistic states, micro-interactions) and Security, Architecture & Edge-Case Audit (auth boundaries, validation, race conditions, N+1 queries). Confirm each finding in the code and return one prioritized `P0`/`P1`/`P2` action list with owners for the Main Session to triage.

### 3. Create Master Orchestrator Skill (`~/.claude/skills/idea-to-ship/SKILL.md`)
Create the master workflow skill for the Main Session (running on **Claude Opus 5.5**, strictly 0 Git commits/merges/pushes):
1. **Trigger:** Whenever the user says "I have an idea..." (with or without `@IDEA.md`) or `/idea-to-ship`, immediately enter Phase 1 without writing code.
2. **Phase 1 - Grill & Stack Lock (Main Session - Opus 5.5):** Read `@IDEA.md` if tagged. Grill relentlessly (`grill-me` style), one question per turn with `AskUserQuestion` and a recommended answer, skipping already-answered points and covering functional edge cases, data/auth rules, visual/interaction standards, full-vision scope, the Sprint 1/Sprint 2 split, and **final tech stack confirmation**, never dropping a core feature. End by summarizing the locked vision and asking the user to confirm (or run `/to-spec`).
3. **Phase 2 - Contract Lock & Auto-Chain Into Sprint 1:** Once confirmed, automatically run back-to-back without pausing between internal setup steps:
   - Spawn `@growth-marketer` (Mode A) -> writes `docs/01-gtm-brief.md` and commits to `dev`.
   - Main Session (Opus 5.5) writes `docs/02-system-design.md` (100% of full app specs: `/to-spec` output if invoked, user flows, Mermaid program flows, ERD) and locks its **Strict API & Schema Contract** (tables, endpoints, request/response DTOs, RFC 7807 error codes) and **Visual Craft & Interaction Spec** (type scale, color tokens, spacing rhythm, motion, breakpoints, empty/loading/error/optimistic states) before any builder spawns; then writes `docs/SPRINT_TRACKER.md` as 2 full-spec vertical sprints: **Sprint 1 `v0.5.0` Core Engine & Design System Foundation** and **Sprint 2 `v1.0.0` Complete Feature Set, Edge Cases & Launch**.
   - Spawn `@infra-db` (Sprint 0 Mode) -> initializes `main`, `staging`, `dev` branches, Docker, CI, the first Alembic or Flyway migration, and commits baseline.
   - Immediately execute **Sprint 1** through the Sprint Execution Loop below.
4. **Phase 3 - Sprint Execution Loop (per sprint):**
   - **Wave 1 - Parallel Builders:** `@backend-dev` (`sonnet`) + `@frontend-dev` (`sonnet`) in isolated `feature/*` worktrees against the locked contract (+ `@growth-marketer` Mode B launch copy in Sprint 2) -> each merges sequentially into `dev`.
   - **Wave 2 - Parallel Verification:** `@qa-tester` (`sonnet`, Playwright desktop + mobile; merges `dev` -> `staging` on PASS) in parallel with `@agy-worker` (`haiku`, Sprint Audit Mode). The Main Session triages both and sends every `FAIL`/`P0`/`P1` back to its builder, then reruns Wave 2.
   - **Launch assets (Sprint 2 only):** `@media-producer` renders the HyperFrames MP4 from `SCRIPT.md` and the QA-passed build, then `@qa-tester` smoke-tests and carries it to `staging`.
   - **Auto-release:** `@infra-db` (Release Mode) commits pending docs, promotes `dev` -> `staging` -> `main`, tags `v0.5.0` / `v1.0.0`, and pushes `origin` only if a remote is configured, without pausing for approval.
   - **Strict Done Gate:** Only mark the sprint `[x] DONE` in `docs/SPRINT_TRACKER.md` after verifying `git log main -n 1` is its release merge and its tag exists.
   - Present a **Sprint Receipt** (`Sprint N of Total - Live on main`, deliverables, QA and audit results, release tag, Notion board URL, next scope) ending with the exact line `/compact focus on docs/SPRINT_TRACKER.md, docs/02-system-design.md, PLAYBOOK.md, and the next sprint tickets`.
5. **Phase 4 - Post-Project Retro Sync:** Hand the user the launch MP4 path, distill lessons from `docs/DECISIONS.md` and `docs/SPRINT_TRACKER.md` into `~/.claude/PLAYBOOK.md`, and push updates to the base template repo.

### 4. Create Base Template Repo Files in `./`
Create:
- `./IDEA.md` with the 4-section template (`Problem`, `Target User`, `Core Loop`, `Must-Have Tech/Constraints`).
- `./CLAUDE.md` (<80 lines: auto-trigger rule for `"I have an idea..."`, one-question-per-turn grilling and contract-lock rule, 2-sprint (`v0.5.0` core, `v1.0.0` full spec + launch) wave and auto-release rule, exact post-sprint `/compact` line, explicit Git/GitHub branch ownership `feature/* -> dev -> staging -> main`, and pointers to `docs/` and `~/.claude/PLAYBOOK.md`).
- `./.worktreeinclude` containing `.env`, `.env.local`, and `docs/`.
- `./docs/01-gtm-brief.md`, `./docs/02-system-design.md`, `./docs/SPRINT_TRACKER.md`, and `./docs/DECISIONS.md` starter templates.
- `./.claude/settings.json` with:
  - `permissions.allow` including `"Bash(agy *)"`, `"Bash(agy-bridge *)"`, and `"Bash(npx hyperframes *)"`.
  - `PreToolUse` PowerShell hook on `Bash` blocking anyone except `infra-db` from merging/pushing/tagging `main`, and blocking anyone except `qa-tester`/`infra-db` from merging/pushing `staging`.
  - `SessionStart` PowerShell hook comparing `./.claude/.template-version` against `~/.claude/PLAYBOOK.md` and printing a 1-line notice if the global playbook was updated.
- `./.claude/.template-version` initialized with the current `Playbook-Version`.