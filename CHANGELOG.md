# Changelog

All notable changes are recorded here, per phase (Keep a Changelog format).

## [Unreleased]

## [0.5.0-phase04] — 2026-11-22 — Dashboard

### Added

- Core `dashboard/`: trade filters (local-date range, accounts, symbols, side, strategies incl.
  "none", tags, result), display-unit conversion with a tick-size table, the KPI catalog
  (26 KPIs), calendar day buckets and month grids with weekly totals, histogram bin widths, and
  `buildDashboard`, which assembles every widget's data from existing core functions.
- Shared contracts: dashboard query string, response, filter options, layout (≤ 5 KPIs, widget
  types and sizes) and templates.
- API: `GET /api/dashboard` (one payload per filter set, never mixing currencies),
  `GET /api/dashboard/options`, and template CRUD with one default per user (advisory lock).
- Web dashboard: KPI row, drag-and-drop widget grid with resize/move/remove/add, standard and
  advanced P&L calendar, equity curve, cumulative P&L, daily P&L, drawdown, distributions
  (P&L, R, day, hour, hold time), win vs loss, Edge Score radar, progress-tracker heatmap and
  recent trades. Global filters in the URL, units toggle, currency switcher, privacy mode and
  saved layout templates.
- Tests: core worked examples (cited in METRICS.md › Dashboard), API parity with core on the
  METRICS book, filters, currencies, templates and isolation; web formatter tests; Playwright
  for filters, privacy mode, units and layout persistence.

### Changed

- The dashboard replaces the Phase 1 summary cards. Gross P&L and charges now sit under the
  Net P&L KPI.
- `@tradejournal/core` exposes `./dashboard` and `./money` entries for the browser.
- Playwright runs 4 workers locally (ADR-028).

## [0.4.1] — 2026-11-22 — Import fixes (Groww, dashboard P&L)

### Added

- Groww "Stocks order history" importer (price = Value ÷ Quantity; executed orders only).
- Generic CSV: "Total value" and "Order status" mappings; warning when a total is mapped as price.
- Equity product auto-detection for Indian charges (same-day round trip = intraday, else delivery).
- Dashboard P&L card shows gross P&L and charges under the net figure.

### Fixed

- Generic CSV read report title rows as the header; it now finds the row with the mapped columns.
- Previews of unrecognised files picked the first line as the header instead of the table header.
- Indian tradebook imports estimated every equity fill as intraday, understating delivery charges.

## [0.4.0-phase03] — 2026-11-22 — Trade import & broker sync

### Added

- Core import layer: RFC 4180 CSV, header-row discovery, DST-aware wall time → UTC, strict
  date/number/side parsing, declarative importers for Zerodha, Upstox, Angel One, Dhan, MT4, MT5,
  NinjaTrader, Tradovate, IBKR (Flex) and thinkorswim, plus a mapping-driven Generic CSV.
- Golden-file tests per importer (fixtures with valid, skipped and malformed rows).
- Indian charges estimated per fill for tradebooks and APIs; MT4 FX conversion to account currency.
- API: upload preview (dry run), import jobs with row error reports and undo, CSV + XLSX,
  idempotent re-import via `(accountId, externalId)`, manual trade entry, execution CRUD.
- Broker sync: Zerodha Kite Connect and Upstox v2 connectors, signed OAuth state, AES-256-GCM
  token encryption, scheduled sync, failures surfaced as connection status + message.
- BullMQ job queue with an in-process worker and scheduler; inline fallback without Redis.
- Web: Import section (upload wizard with instant preview and column mapping, live job report,
  error-report CSV, history, manual entry, executions table) and broker connections in Settings.
- Migration: execution source, import-job counts/errors/mapping, connection sync status.

### Changed

- Production now requires `ENCRYPTION_KEY`.
- `@tradejournal/core` exposes a `./time` entry for the web app.

### Fixed

- Partial execution edits no longer reset fees (zod `.partial()` kept defaults).
- Excel times no longer lose a second to floating-point day fractions.

## [0.3.0-phase02] — 2026-11-21 — Trade engine & metrics core

### Added

- `core` trade engine: executions → trades with scale in/out, partial fills, shorts, flips,
  open positions, fee allocation and FIFO / LIFO / weighted-average costing; multi-leg grouping.
- Metrics: net/gross P&L, win %, profit factor, avg win/loss, largest win/loss, streaks,
  expectancy, R, max/avg drawdown (and %), recovery factor, volume, MAE/MFE, hold time,
  consistency, and the 0–100 **Edge Score**.
- Series and buckets: equity curve, drawdown series, daily + cumulative P&L (DST-safe, per time
  zone), hour-of-day, day-of-week, holding time, P&L and R histograms.
- MAE/MFE from price bars, exit efficiency (potential vs actual), display units (currency, %,
  R, points, ticks, pips).
- Indian charges engine (brokerage, STT, exchange, SEBI, GST, stamp duty) for equity intraday,
  delivery, futures and options; generic per-unit / percent commissions.
- `trade_fills` table, `openQuantity`, `legGroup`, `firstExecutionId` (reversible migration that
  preserves existing links).
- API: `rebuildAccountTrades`, `POST /api/accounts/:id/rebuild`; changing an account's P&L
  method rebuilds its trades and keeps annotations.
- Tests: fast-check property tests (Σ trades == cash flow, method independence, exact
  allocation), DST/time-zone cases, worked examples for every formula, and a check that every
  METRICS.md citation names a real test. Core coverage 100%.

### Changed

- Seed writes raw executions (scale-ins, partials, flips, option spreads, real Indian charges)
  and builds trades through the engine.
- `money()` uses a 40-digit Decimal; fee and WAVG cost splits round to 10 dp with exact remainders.

### Removed

- `executions.tradeId` (replaced by `trade_fills`).

## [0.2.0-phase01] — 2026-11-21 — Auth, accounts, data model

### Added

- Better Auth in the API: sign-up, login, logout, password reset by email (1-hour token,
  revokes other sessions), password change, GitHub/Google OAuth when configured.
- Same-origin `/api` proxy from Next.js to Fastify; first-party session cookies.
- `/api/me` settings (name, timezone, currency, default P&L method, theme) and
  `/api/accounts` CRUD with archive/unarchive for live, demo and prop accounts.
- `/api/trades/summary`: per-currency net P&L excluding archived accounts.
- Full Prisma domain schema (38 models) with a reversible init migration (`down.sql`) and
  `migrate:verify` (up → down → up on a scratch DB).
- Deterministic demo seed (`pnpm db:seed`): 4 accounts, ~175 trades with executions, tags,
  strategies, journals and a prop evaluation.
- `core`: `roundTripPnl` and `rMultiple`, with worked examples in METRICS.md.
- Web: login, sign-up, forgot/reset password; protected shell with user menu; Settings
  (Profile, Preferences, Accounts, Security); dashboard welcome with a live summary.
- Purple and true-black OLED theme as the default, with page/stagger/pop motion, glow and
  optimistic updates (TanStack Query); theme choice saved to the account.
- Mailpit in docker-compose for local email.
- Tests: auth flows, settings, accounts, user isolation, archive retention and seed
  integration tests against Postgres; Playwright sign-up → accounts → settings → logout →
  login journey (desktop + mobile).

### Changed

- Dark theme is the default (was system).
- Playwright boots production builds of both the API and the web app.
- CI: the integration job runs migrations, migration verify, integration tests and the
  seed; the e2e job gets Postgres.

### Removed

- `NEXT_PUBLIC_API_URL`; the browser uses the same-origin proxy (`API_URL` is server-side).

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
