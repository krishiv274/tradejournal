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

## ADR-011 — Same-origin API through a Next.js rewrite (Phase 1)

**Context.** ADR-001 split web (Next) and API (Fastify) into two origins. Auth cookies across
origins need `SameSite=None`, CORS with credentials, and per-environment cookie domains.
**Decision.** The browser only talks to the web origin. `next.config.ts` rewrites `/api/*`
(and `/api/health`) to `API_URL`. All API routes live under `/api`. Server components call
the API directly with the forwarded cookie (`lib/session.ts`).
**Consequences.** First-party `SameSite=Lax` cookies; OAuth callbacks and reset links use
the public web URL (`APP_URL`). `API_URL` is read when the web app builds/starts. CORS
stays on the API only for direct calls.

## ADR-012 — Better Auth for authentication; `AuthAccount` naming (Phase 1)

**Decision.** Resolves ADR-010: Better Auth `1.7.20` with its Prisma adapter, mounted in
Fastify at `/api/auth/*` through a small raw-body bridge (`routes/auth.ts`). Email +
password (scrypt hashes), DB sessions (30 days, sliding daily), password reset (1-hour
tokens, revokes other sessions), GitHub/Google OAuth enabled only when both id and secret
are set. Telemetry off; rate limiting on in production.
**Naming.** Better Auth's credential/OAuth table is called "account". The spec's domain
`Account` is a trading account, so Better Auth's model is renamed `AuthAccount`
(`auth_accounts`).
**Preferences** (timezone, currency, default P&L method, theme) live on `User` but are not
declared to Better Auth, so sign-up can't set them; DB defaults apply.

## ADR-013 — Numeric precision for money, prices and quantities (Phase 1)

**Decision.** Every money/price/quantity column is `numeric(28,10)` (18 integer + 10
fractional digits). This covers crypto quantities and sub-pip FX prices as well as large INR
balances, in one type. R-multiple is `numeric(12,4)`. On the wire, these values are decimal
strings validated by `decimalStringSchema`; JS numbers are rejected.

## ADR-014 — Reversible migrations via generated `down.sql` (Phase 1)

**Context.** Prisma Migrate has no down migrations; the DoD requires reversible migrations
tested on a fresh DB.
**Decision.** Each migration folder holds a `down.sql` generated with
`prisma migrate diff --from-schema <schema at this migration> --to-schema <schema before> --script`
(`--to-empty` for the first). `pnpm --filter @tradejournal/db migrate:verify` builds a scratch
database, applies all migrations, applies every `down.sql` newest-first, asserts an empty
schema, migrates up again and asserts no drift from `schema.prisma`. CI runs it.

## ADR-015 — Isolation by `userId` on every row; 404 for foreign ids (Phase 1)

**Decision.** Every user-owned table carries an indexed `userId`, even when it could be
derived through a parent (e.g. `Trade.userId` beside `accountId`). Route handlers get
`request.userId` from the session guard and filter by it. A resource owned by someone else
returns 404 (never 403), so ids can't be probed. Integration tests prove this per endpoint.
`analyticsTradeScope(userId)` (user's trades on non-archived accounts) is the starting
filter for all dashboard/report queries; archiving never deletes data.
Writes from an untrusted `Origin` get a 403, on top of `SameSite=Lax`.

## ADR-016 — OLED-black + violet default theme; CSS-only motion (Phase 1)

**Decision (user request).** Dark is the default theme: true black `#000` background (OLED
pixels off), near-black violet-tinted surfaces and an electric violet accent; light mirrors
it on lavender-white. The user's choice is stored on their account and applied on load.
Motion is CSS keyframes and transitions (page enter, stagger, pop-in, glow), with no
animation library, and is disabled under `prefers-reduced-motion`. TanStack Query gives
optimistic updates so actions feel instant.

## ADR-017 — Metric definitions that could reasonably go either way (Phase 2)

**Decision.** (All in `docs/METRICS.md` with worked examples.)

- **Win %** = winners ÷ (winners + losers). Break-even trades are excluded, so a scratch
  doesn't count as a loss.
- **Expectancy** = net P&L ÷ all trades (break-evens included): the average result per trade.
- **Consecutive wins/losses**: a break-even trade ends both streaks.
- **Daily P&L** buckets a trade by the local calendar date of its _close_ in the account's
  time zone; hour/weekday buckets use the _open_ time (when the decision was made).
- **Consistency** = winning days ÷ trading days.
- **Edge Score** uses the weights from the spec. Ratios scale linearly to 100 at a cap
  (PF 3, avg win/loss 2.5, win % 60%, recovery factor 3). The drawdown sub-score compares
  max drawdown with gross profit, so it works without an account balance.
  **Why.** These are the conventions traders expect from journals and prop dashboards, and
  they avoid divide-by-zero edge cases. They are centralised, so changing one is a one-line
  edit plus its worked example.

## ADR-018 — `trade_fills` join table; trade identity = first execution (Phase 2)

**Context.** A flip execution closes one trade and opens the next, so `Execution.tradeId`
can't represent it. Rebuilding trades from executions (P&L method change, imports) must not
lose user annotations.
**Decision.** `trade_fills(tradeId, executionId, role, quantity, fees, realizedGross)`
replaces `executions.tradeId`. Each trade stores `firstExecutionId`. A rebuild matches
trades by it and updates them in place, so their relations (tags, notes, strategy, rule
checks, replays) survive. Trades no longer produced are deleted. The migration copies the
old links; `down.sql` restores the first link per execution.

## ADR-019 — Where core rounds internally (Phase 2)

**Decision.** Core computes with a 40-significant-digit Decimal and rounds internally in only
two places, both to 10 dp (the `numeric(28,10)` storage scale): (1) the pro-rata fee share
of a flip's closing part, and (2) the cost share of a partial exit under WAVG. In both cases
the remainder goes to the other part (or the final exit), so totals are exact. Property
tests check this: Σ trade net == cash-flow P&L, and closed-trade P&L is identical across
FIFO/LIFO/WAVG.

## ADR-020 — Indian charges are dated data, presented as estimates (Phase 2)

**Decision.** STT, exchange, SEBI, stamp duty and GST rates live in `INDIAN_RATES` with an
`effectiveFrom` date (2024-10-01); brokerage is a pluggable plan (default: discount broker).
Each component is rounded to paise. The engine is used for estimates (seed data, manual
entry) — imported broker contract-note charges always take precedence. Not tax advice.

## ADR-021 — Background jobs: BullMQ in the API process, inline fallback (Phase 3)

**Decision.** Imports and broker syncs run as jobs on one BullMQ queue, with the worker
inside the API process (concurrency 2). A job scheduler enqueues `sync-all` every
`SYNC_INTERVAL_MINUTES`. Imports retry up to 3 times with backoff; they are idempotent, so a
retry never duplicates. When Redis doesn't answer at boot in dev/test (or `JOBS_INLINE=true`),
jobs run inline in the request and scheduled sync is off; production never falls back.
**Why.** One deployable keeps the stack small now. The worker can move to its own entrypoint
later without changing job code. Inline mode keeps a fresh clone and the tests simple.
**Trade-off.** The upload travels in the job payload (base64, 10 MB default limit) instead of
object storage. Files are never stored after processing, which keeps user data minimal.

## ADR-022 — Importers are pure core code; dedupe by stable external ids (Phase 3)

**Decision.** Parsing lives in `packages/core/src/import` (no I/O): CSV parsing, header-row
discovery, strict value parsing, and declarative per-broker importers matched by header
aliases. The API only turns files into rows (CSV text, or XLSX via `read-excel-file` with
numbers kept as exact strings). Every fill gets `externalId = <importer>:<key>`. The key is the
broker's fill/trade id when present, otherwise a deterministic content key plus the
occurrence count in the file. `(accountId, externalId)` is unique and inserts use
`skipDuplicates`, so re-importing is a no-op. API syncs share the namespace
(`zerodha:id:<trade id>`), so a synced fill and the same fill in a later tradebook upload
dedupe against each other.
**Row errors** (line, reason, original values) never abort a file. Only an unreadable file, or a
file-level mismatch with nothing importable, fails the job.
**Caveat.** Broker layouts are matched by aliases from representative exports. Real user files
may need more aliases; the Generic mapping is the fallback (ROADMAP gap).

## ADR-023 — Broker sync only through official APIs; tokens encrypted at rest (Phase 3)

**Decision.** Connectors exist only where the broker offers a documented API (Zerodha Kite
Connect v3, Upstox API v2). No scraping, no storing broker passwords. OAuth-style flow with
HMAC-signed, 10-minute state bound to the user. Sessions are sealed with AES-256-GCM
(`ENCRYPTION_KEY`, versioned `v1.` format, authenticated). Both brokers expire sessions daily
at 06:00 IST, so expiry is stored and an expired connection reports "Reconnect" instead of
calling the API. Failures set the connection to `ERROR` with a user-safe `lastError`, shown in
the UI until a later sync succeeds. Each sync is also recorded as an import job.

## ADR-024 — Charges and currency conversion where exports leave them out (Phase 3)

**Decision.** Indian tradebooks and APIs omit charges, so each fill gets an estimate from the
core charges engine (ADR-020). Equity defaults to intraday unless the user ticks "delivery"
(API syncs use the CNC/MIS product). MT4 round trips quoted outside the account currency
(USDJPY on a USD account) derive an effective multiplier from the statement's own profit, so
P&L matches the broker. MT5 deals don't pair profit with both legs; those pairs need a
multiplier override (ROADMAP gap). MetaTrader swap credits are dropped because fees can't be
negative (gap).

## ADR-025 — Order totals, order status and inferred equity product (Phase 3 fix, v0.4.1)

**Context.** A user's Groww "Stocks order history" export has a **Value** column (the order
total) and no per-unit price. Mapped through Generic CSV as the price, every trade's P&L was
multiplied by its quantity again (₹29,459 real gross showed as ₹21.19 crore). Generic CSV also
read the first row as the header, but Groww puts five title rows above the table.
**Decision.**

- A dedicated **Groww** importer: price = Value ÷ Quantity (rounded to 10 dp), only "Executed"
  orders are fills, DD-MM-YYYY 12-hour times.
- **Generic CSV** can map either a per-unit price or a **total value**, and an **order status**
  column (anything not executed/filled/complete is skipped). It finds its header as the first
  row holding every mapped column. "Value"-like headers are suggested as totals, and the UI warns
  when a total-like column is mapped as the price.
- Without a detector, the header row is the first of the widest rows (titles are narrower).
- **Equity product for Indian charges** defaults to AUTO: a symbol bought and sold back to flat
  on the same local day is intraday, anything held is delivery. Charges are computed after the
  whole file is read. An explicit INTRADAY/DELIVERY choice still applies to every fill.
- The dashboard shows gross P&L and charges under net P&L, because broker P&L reports are
  usually gross.
  **Caveat.** When Value ÷ Quantity doesn't terminate, the 10 dp price can leave sub-paisa
  residue in P&L (invisible after display rounding).

## ADR-026 — Chart geometry is the only place decimals become numbers (Phase 4)

**Context.** Recharts positions marks with JavaScript numbers. Money must never be computed
with floats (ADR-007).
**Decision.** The API sends every amount as a decimal string. The web app converts a string to
a number (`toChartNumber`) only to place bars, points and the calendar's colour intensity.
Labels, tooltips, KPI cards and calendar cells format the original strings (Intl formats
numeric strings exactly), and weekly/monthly calendar totals are computed by core's
`monthGrid` on Decimals. A float rounding error can move a pixel but can never change a figure
the user reads.

## ADR-027 — Dashboard data: one response, one currency, units as re-expressed trades (Phase 4)

**Context.** Widgets must equal `packages/core` outputs. Users can have INR and USD accounts,
and the spec asks for money/%/R/ticks/pips/points units.
**Decision.**

- `GET /api/dashboard` loads the closed trades in scope and returns everything from
  `buildDashboard` (core) in one payload. The web app recomputes nothing.
- **Currency:** amounts are never summed across currencies. The response uses the requested
  currency, else the user's currency, else the currency with most trades. It lists the others
  with their trade count, and the UI offers a switcher.
- **Units:** each trade's net P&L is replaced by its value in the unit and core runs unchanged.
  Trades with no value in a unit (no R, unknown tick size) are left out and counted. Win %,
  profit factor and other count/ratio KPIs always come from currency, so the units toggle never
  reclassifies winners.
- **Dates and calendar** use the user's time zone (the reporting zone). Trades are bucketed by
  local close date, as in `dailyPnl`.
- **Layouts** live in `DashboardTemplate.layout` (JSON validated by the shared zod schema: at
  most five unique KPIs, known widget types, widths 4/6/8/12 of a 12-column grid, heights 1–2).
  Template writes take a per-user Postgres advisory lock, so concurrent first loads create one
  default and exactly one template is the default.
- **Privacy mode** is a per-browser preference (localStorage), like the sidebar state. It hides
  what is on screen and is not access control.
- **Filters in the URL** so views reload and can be bookmarked.

## ADR-028 — Four Playwright workers locally (Phase 4)

**Context.** With 8 workers (half of 16 cores) the e2e suite timed out at random. Every test
signs up a new user, and password hashing on the single API process stalled page loads.
**Decision.** `workers: 4` outside CI (CI keeps Playwright's default for its smaller runners).
The full suite passes repeatedly at 4.
