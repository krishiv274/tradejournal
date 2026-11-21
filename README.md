# TradeJournal

A personal trading journal, analytics, replay, backtesting and AI-review platform, built
phase by phase. See `docs/ROADMAP.md` for status.

## Requirements

- Node.js 26 (`.nvmrc`) and pnpm 10 (`npm i -g pnpm@10`)
- Docker Desktop (for Postgres 16 and Redis 7)

## Run it

```bash
pnpm i
docker compose up -d     # Postgres :5432, Redis :6379
pnpm dev                 # web http://localhost:3000 · api http://localhost:4000/health
```

No `.env` is needed for local dev; defaults match `docker-compose.yml`. To override, copy
`.env.example` to `.env`. Without Docker running the app still starts, and `/health` reports
`degraded`.

## Quality checks

```bash
pnpm lint            # ESLint
pnpm typecheck       # tsc --strict across all packages
pnpm test            # Vitest unit + API integration tests
pnpm test:coverage   # same, with coverage thresholds (core ≥ 95%)
pnpm test:e2e        # Playwright (first time: pnpm --filter @tradejournal/web exec playwright install chromium)
pnpm format:check    # Prettier
```

Commits must follow Conventional Commits (enforced by commitlint); staged files are
formatted by lint-staged on commit.

## Layout

`apps/web` (Next.js) · `apps/api` (Fastify) · `packages/core` (pure domain logic) ·
`packages/shared` (zod schemas) · `packages/db` (Prisma) · `packages/config` (tsconfig).
Details in `docs/ARCHITECTURE.md`; decisions in `docs/DECISIONS.md`; metric formulas in
`docs/METRICS.md`.

## Track progress

- `bash scripts/progress.sh` (or `pnpm progress`) — current phase, history, tags, completion %
- `docs/ROADMAP.md` · `CHANGELOG.md` · `git tag -n`

## Building the next phase

Start Claude Code at the repo root, paste `docs/PROMPT.md` (or say "continue"), review each
phase report and reply `approved` to move on.
