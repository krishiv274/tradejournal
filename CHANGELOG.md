# Changelog

All notable changes are recorded here, per phase (Keep a Changelog format).

## [Unreleased]

## [0.1.0-phase00] — 2026-11-21 — Foundations

### Added

- pnpm + Turborepo monorepo: `apps/web`, `apps/api`, `packages/{core,shared,db,config}`.
- Strict TypeScript, ESLint 9, Prettier, Husky + lint-staged + commitlint.
- Vitest in every package (core coverage gate ≥ 95%); Playwright e2e (desktop + mobile).
- GitHub Actions CI: format, lint, typecheck, coverage, build, API-vs-real-services
  integration check, Playwright.
- Docker Compose for Postgres 16 and Redis 7; `.env.example`; API Dockerfile.
- Fastify API with pino logging, zod-validated env, Sentry-ready error hook and
  `GET /health` (Postgres + Redis probes with timeouts, `ok`/`degraded`).
- Next.js app shell: grouped collapsible sidebar, mobile drawer, topbar with API status,
  light/dark/system theme, semantic design tokens, original logo, 404 page.
- `packages/core` Decimal money helpers; Prisma 7 client factory (schema in Phase 1).
- Docs: ARCHITECTURE, DECISIONS (ADR-001…010), METRICS skeleton, `scripts/progress.sh`.

### Scaffold

- Project scaffold: build prompt, roadmap, project rules.
