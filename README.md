# TradeJournal

A personal trading journal, analytics, replay, backtesting and AI-review platform, built
phase by phase. See `docs/ROADMAP.md` for status.

## Requirements

- Node.js 26 (`.nvmrc`) and pnpm 10 (`npm i -g pnpm@10`)
- Docker Desktop (for Postgres 16, Redis 7 and Mailpit)

## Run it

```bash
pnpm i
docker compose up -d     # Postgres :5432, Redis :6379, Mailpit :8025
pnpm db:migrate          # apply database migrations
pnpm db:seed             # optional: demo user with ~175 realistic trades
pnpm dev                 # web http://localhost:3000 · api http://localhost:4000/health
```

Sign up at http://localhost:3000/signup, or log in as the seeded demo user
**demo@tradejournal.dev / demo-password-123** (INR, USD and prop FX accounts plus an archived
paper account). Re-running `pnpm db:seed` replaces the demo user.

No `.env` is needed for local dev; defaults match `docker-compose.yml` and password-reset
links are printed in the API log. To deliver them to Mailpit instead, copy `.env.example` to
`.env` and set `SMTP_URL=smtp://localhost:1025` (inbox at http://localhost:8025). GitHub /
Google buttons appear once a provider's client id and secret are set; the callback URL is
`<APP_URL>/api/auth/callback/<provider>`. Production requires `BETTER_AUTH_SECRET` (32+ chars). Without Docker running the app still starts, and `/health` reports
`degraded`.

## Importing trades

Open **Import** in the sidebar and drop a broker export (CSV or XLSX). Zerodha, Upstox, Angel One,
Dhan, MetaTrader 4/5, NinjaTrader, Tradovate, IBKR (Flex) and thinkorswim are recognised from
their columns; anything else goes through **Generic CSV** column mapping. Re-importing a file
never duplicates fills, bad rows are listed with their line numbers, and any import can be
undone. Sample files: `packages/core/src/import/__fixtures__/`.

Broker API sync (Zerodha Kite Connect, Upstox) needs developer-app credentials in `.env`
(`ZERODHA_API_KEY` …) and the redirect URL `<APP_URL>/api/connections/callback/<broker>`
registered with the broker; then use **Connect** on an INR account in Settings → Accounts.
Scheduled sync runs every 15 minutes when Redis is available.

## Dashboard

The dashboard shows up to five KPI cards (pick any KPI under **Customize → Choose KPIs**) and a
grid of widgets: P&L calendars, equity curve, cumulative and daily P&L, drawdown, distributions,
win vs loss, Edge Score, progress tracker and recent trades. In **Customize** you can drag
widgets by their grip (or use the arrow buttons), change their width and height, and add or
remove them. **Save layout** stores the layout in the current template. The template menu
creates, duplicates, renames, deletes and sets the default template.

Filters (dates, accounts, symbols, side, strategies, tags, result) and the units toggle (money,
%, R, points, ticks, pips) are kept in the URL, so a view can be bookmarked. The eye button
turns on **privacy mode**: money amounts are masked, while percentages and ratios stay visible.
Amounts are never added up across currencies. When the accounts in view hold several
currencies, pick one with the currency switcher.

## Quality checks

```bash
pnpm lint            # ESLint
pnpm typecheck       # tsc --strict across all packages
pnpm test            # Vitest unit tests
pnpm test:int        # API integration tests against Postgres (needs docker compose)
pnpm test:coverage   # same, with coverage thresholds (core ≥ 95%)
pnpm test:e2e        # Playwright, 4 workers locally (first time: pnpm --filter @tradejournal/web exec playwright install chromium)
pnpm format:check    # Prettier
pnpm --filter @tradejournal/db migrate:verify   # migrations up -> down -> up on a scratch DB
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
