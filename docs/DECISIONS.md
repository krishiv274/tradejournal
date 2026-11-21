# Architecture Decision Records

Short ADRs for every non-obvious choice. Newest at the bottom. Status: Accepted unless noted.

## ADR-001 — Standalone Fastify API instead of Next.js route handlers (Phase 0)

**Context.** Imports, broker sync, backtests and AI runs need long-lived BullMQ workers,
streaming, and scheduled jobs. Next route handlers tie the API to the web runtime and its
deployment model.
**Decision.** `apps/api` is a Fastify 5 service; `apps/web` is a pure Next.js client/SSR app
that calls it. Workers will live alongside the API (same package, separate entrypoint).
**Consequences.** Two processes in dev (`pnpm dev` runs both via Turborepo). CORS is configured
on the API. Auth sessions must work across the two origins (resolved in Phase 1).

## ADR-002 — Turborepo on top of pnpm workspaces (Phase 0)

**Decision.** Use Turborepo for task orchestration (`^build` ordering, caching).
**Why.** Internal packages compile to `dist/`; consumers must build dependencies first.
Turbo encodes that once in `turbo.json` instead of hand-ordered scripts.

## ADR-003 — Internal packages compile to `dist/` (Phase 0)

**Decision.** `core`, `shared`, `db` are built with `tsc` and consumed via `exports` → `dist`.
**Why.** The API runs plain Node in production (no bundler), so it needs compiled JS. One
model for every consumer avoids "works in dev, breaks in prod" resolution bugs.
**Trade-off.** `pnpm dev` builds packages once up front; changes to a package during dev
need a rebuild (`pnpm build --filter <pkg>`). Watch mode can be added later if this hurts.

## ADR-004 — Pin TypeScript 6.0 and ESLint 9 (Phase 0)

**Context.** TypeScript 7 and ESLint 10 are current, but `typescript-eslint` 8.x supports
TS `<6.1` and the React/Next ESLint plugins support ESLint `^9`.
**Decision.** Pin `typescript@6.0.3` and `eslint@9.39.5`. Revisit when the plugins catch up.

## ADR-005 — Node 26 locally and in CI (Phase 0)

**Context.** The machine had no Node; `winget` installed the current LTS, Node 26. Prisma
7.10's preinstall prints "Prisma only supports Node.js 20.19+, 22.12+, 24.0+" as a warning
on Node 26, though its `engines` field (`>=24.0`) allows it. Install, `prisma generate`, the
build and the runtime client all work on 26 in our checks; the warning is cosmetic.
**Decision.** `.nvmrc` = 26; CI uses `.nvmrc`. Dockerfile uses `node:26-alpine`.
**Note.** Node 26 dropped bundled corepack, so pnpm is installed with `npm i -g pnpm@10`
and pinned via `packageManager`.

## ADR-006 — Prisma 7 with the `pg` driver adapter (Phase 0)

**Decision.** Use Prisma 7's `prisma-client` generator (output in `packages/db/src/generated`,
git-ignored) with `@prisma/adapter-pg`. Config in `prisma.config.ts`.
**Why.** Prisma 7 is adapter-first; the npm `latest` tag points at an 8.0 RC, so we pin the
stable `7.10.1` explicitly.
**Gotcha.** Prisma's generator does not resolve a relative tsconfig `extends` through the
workspace symlink, so `packages/config/tsconfig.lib.json` is self-contained.

## ADR-007 — Money is `Decimal`, never `number` (Phase 0)

**Decision.** `packages/core` exposes `money()`; it accepts `string | Decimal` only, so float
literals cannot enter P&L math at the type level. DB columns will be Postgres `numeric`.

## ADR-008 — Health endpoint always returns 200 (Phase 0)

**Decision.** `GET /health` returns 200 with `status: "ok" | "degraded"` and per-dependency
checks; each probe has a 1.5s timeout.
**Why.** Liveness ("process is up") and dependency health are different signals. Returning
200 keeps the app usable and debuggable when Postgres/Redis is down; the body says why.
A strict readiness endpoint can be added for orchestrators in Phase 15.

## ADR-009 — Dev-only fallback service URLs (Phase 0)

**Decision.** Outside `NODE_ENV=production`, missing `DATABASE_URL` / `REDIS_URL` fall back to
the docker-compose values. Production still fails fast on missing config.
**Why.** Meets the Phase 0 AC (fresh clone → `pnpm dev`) without requiring a `.env` copy step.

## ADR-010 — Auth library deferred to Phase 1 (Phase 0)

**Context.** The spec suggests Auth.js or Lucia. Lucia is deprecated; Auth.js is Next-centric,
which fits poorly with a separate Fastify API (ADR-001).
**Decision.** Choose in Phase 1; leading candidate is Better Auth (framework-agnostic, Prisma
adapter, email/password + OAuth). Recorded here so the choice is not forgotten.
