# Phase 0 — Foundations

Branch: `phase/00-foundations` · Target tag: `v0.1.0-phase00`

## Goal

A fresh clone runs `pnpm i && docker compose up -d && pnpm dev` and gets a working
app shell (web + API health endpoint), with lint, typecheck, unit and e2e tests green
locally and in GitHub Actions.

## Stack decisions (details go in `docs/DECISIONS.md`)

- pnpm workspaces + Turborepo for task orchestration/caching.
- `apps/web`: Next.js (App Router) + TypeScript + Tailwind + shadcn/ui-style components (own tokens).
- `apps/api`: **Fastify** (standalone service). Chosen over Next route handlers because
  imports, broker sync, backtests and AI runs need long-lived workers (BullMQ) and an API
  that is not tied to the web framework's runtime.
- `packages/core` (pure TS, no I/O), `packages/shared` (zod schemas/types),
  `packages/db` (Prisma + Postgres; empty schema now, real model in Phase 1),
  `packages/config` (shared tsconfig/eslint presets).
- Decimal money via `decimal.js` (wired in Phase 2; noted now).
- Auth library chosen in Phase 1 (Lucia is deprecated; candidate: Better Auth).

## Files to add

- Root: `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json`,
  `eslint.config.mjs`, `.prettierrc`, `.prettierignore`, `.editorconfig`, `.nvmrc`,
  `commitlint.config.cjs`, `.husky/{pre-commit,commit-msg}`, `.lintstagedrc`,
  `docker-compose.yml` (Postgres 16, Redis 7), `.env.example`, `vitest.workspace.ts`.
- `apps/web`: Next app, Tailwind config with CSS-variable design tokens, theme provider
  (dark/light/system), app shell (collapsible sidebar with all future sections, topbar with
  theme toggle), placeholder dashboard page, Playwright config + shell e2e test.
- `apps/api`: Fastify server, pino logging, `/health` (process + Postgres + Redis checks),
  env validation with zod, Sentry-ready error hook (no-op without DSN), Dockerfile,
  integration test via `fastify.inject`.
- `packages/core`: placeholder `version`/util + Vitest test (coverage threshold set up).
- `packages/shared`: env/health zod schemas + tests.
- `packages/db`: Prisma schema stub, client export.
- `.github/workflows/ci.yml`: install → lint → typecheck → test → build → Playwright.
- `scripts/progress.sh`.
- Docs: `docs/DECISIONS.md`, `docs/METRICS.md` (skeleton), `docs/ARCHITECTURE.md`,
  README run instructions.

## Data model changes

None (Prisma stub only; full model is Phase 1).

## Risks

- Local toolchain: Node/pnpm/Docker must be installed on the dev machine.
- Windows dev environment: keep scripts cross-platform (no bash-only npm scripts;
  `progress.sh` runs under Git Bash).
- Health check must degrade gracefully (report `degraded`, not crash) when DB/Redis is down,
  so CI e2e can run without services.

## Acceptance criteria

- [x] `pnpm i && docker compose up -d && pnpm dev` starts web (3000) + api (4000)
- [x] `pnpm lint`, `pnpm typecheck`, `pnpm test` green locally
- [x] Playwright shell test green
- [x] CI workflow green on GitHub
- [x] Tag `v0.1.0-phase00`

## Outcome

All acceptance criteria verified on 2026-11-21: local Windows run with Docker
(`/health` → `ok`, database and redis `up`), lint/typecheck/format clean, 22 unit and
API tests, 9 Playwright tests (desktop + mobile), and CI run 44879975664 green on all
three jobs (quality, integration against Postgres + Redis, e2e).
