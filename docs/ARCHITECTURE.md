# Architecture

```
            ┌──────────────┐  /api/* proxy  ┌──────────────┐
 browser ──▶│  apps/web    │ ─────────────▶ │  apps/api    │──▶ PostgreSQL (Prisma)
 (1 origin) │  Next.js     │   (rewrites)   │  Fastify     │──▶ Redis (BullMQ, Phase 3+)
            └──────┬───────┘                │ + Better Auth│──▶ SMTP (Mailpit in dev)
                   │                        └──────┬───────┘
                   │ imports                       │ imports
                   ▼                               ▼
            packages/shared  (zod schemas + types, used by both)
            packages/core    (pure domain logic: metrics, parsers, rules — no I/O)
            packages/db      (Prisma schema, migrations, client factory)
            packages/config  (shared tsconfig presets)
```

## Packages

| Package           | Role                                              | Rules                                                                    |
| ----------------- | ------------------------------------------------- | ------------------------------------------------------------------------ |
| `apps/web`        | Next.js App Router UI, Tailwind tokens, app shell | No business math; calls the API                                          |
| `apps/api`        | Fastify HTTP API; later BullMQ workers            | Validates input with `shared` schemas; per-user isolation in every query |
| `packages/core`   | Metrics engine, importers' parsing, rule engines  | Pure functions, no I/O, ≥95% coverage, Decimal money                     |
| `packages/shared` | zod schemas/types for env, API contracts          | No runtime dependencies besides zod                                      |
| `packages/db`     | Prisma schema + client                            | Only `apps/api` (and workers) import it                                  |
| `packages/config` | tsconfig presets                                  | —                                                                        |

## Build model

Internal packages compile to `dist/`; Turborepo builds dependencies first (`^build`) for
`dev`, `build`, `typecheck` and `test`. See ADR-002/003 in `DECISIONS.md`.

## Web shell

- Navigation is data-driven from `apps/web/src/lib/nav.ts`; each section maps to a roadmap phase.
- Theme: OLED black + violet by default (ADR-016). `next-themes` toggles a `dark` class on `<html>`; colors are semantic CSS variables
  in `globals.css` (`--surface`, `--muted`, `--profit`, `--loss`, `--accent` …) exposed to
  Tailwind via `@theme inline`.
- UI preferences (sidebar collapsed, theme) live in `localStorage`; no app data does.

## Auth & sessions (Phase 1)

- Better Auth runs inside Fastify at `/api/auth/*` (`apps/api/src/routes/auth.ts` bridges
  Fastify to Better Auth's fetch handler with the raw body). Sessions are DB rows; the cookie
  is first-party because the browser only sees the web origin (ADR-011, ADR-012).
- `routes/protected.ts` guards everything else: resolves the session, sets
  `request.userId`, rejects untrusted-origin writes. Every query filters by `userId` (ADR-015).
- The web `(app)` layout resolves the user server-side (`lib/session.ts`) and redirects to
  `/login`; `(auth)` pages redirect signed-in users to the dashboard.
- Mail goes through a `Mailer` seam: SMTP when `SMTP_URL` is set, otherwise the log.

## Data model

`packages/db/prisma/schema.prisma` holds the full domain from the spec (auth tables,
accounts, executions, trades, tags, strategies, journal, notes, progress, imports, broker
connections, prop firms, backtests, replays, AI, spaces, courses, audit log). Later phases
extend it. Archived accounts keep their data; analytics start from `analyticsTradeScope`.

## Trade engine (Phase 2)

`packages/core` turns executions into trades (`aggregate.ts`: lifecycle, scale in/out, flips,
FIFO/LIFO/WAVG) and trades into metrics (`metrics.ts`, `edge-score.ts`, `series.ts`,
`buckets.ts`, `excursion.ts`, `units.ts`, `charges.ts`). The API persists the engine output
with `services/trade-builder.ts` (`rebuildAccountTrades`): executions → trades + `trade_fills`,
updating trades in place by first execution so annotations survive (ADR-018). Every formula is
in `docs/METRICS.md`, and a test checks each citation there against a real test.

## Import & sync (Phase 3)

```
file ─▶ POST /api/imports/preview (dry run) ─▶ POST /api/imports ─▶ ImportJob + queue
                                                                    │
  worker: readUpload (CSV/XLSX → rows) ─▶ core importSheet (detect/map, row errors)
        ─▶ createMany skipDuplicates (accountId, externalId) ─▶ rebuildAccountTrades
broker API ─▶ connector.fetchFills ─▶ same insert path (source SYNC, job sync:<broker>)
```

Importers are pure core code (ADR-022). Jobs run on BullMQ in-process with a scheduled
`sync-all`, or inline without Redis (ADR-021). Connector tokens are AES-GCM sealed (ADR-023).
Manual entry and execution edits write executions and rebuild the account.

## API

- `buildApp(deps)` takes its probes, logger and error reporter as dependencies, so tests use
  `fastify.inject` without real services.
- Logging: pino (pretty in dev, JSON in prod).
- Errors: 5xx details are hidden from clients and passed to an optional reporter
  (Sentry-ready seam).
- `/api/me` (GET, PATCH settings) · `/api/accounts` CRUD + `/archive`, `/unarchive` ·
  `/api/trades/summary` (per-currency net P&L, archive-aware) · `POST /api/accounts/:id/rebuild`.
- `/api/imports` (+ `/preview`, `/importers`, `/:id`, undo via DELETE) · `/api/accounts/:id/executions`,
  `/api/executions/:id`, `/api/accounts/:id/trades/manual` · `/api/brokers`,
  `/api/accounts/:id/connections`, `/api/connections/:id` (+ `/sync`), OAuth callback.
- `GET /health` → `{ status: ok|degraded, version, uptimeSeconds, timestamp, checks }`.

## Testing

- Unit: Vitest in each package (`pnpm test`; `pnpm test:coverage` enforces core thresholds).
- API integration: `fastify.inject` locally; CI also boots the built API against Postgres and
  Redis service containers.
- Integration: `pnpm test:int` runs `apps/api/src/*.int.test.ts` against a real
  `tradejournal_test` database (created and migrated automatically) with real Better Auth.
- E2E: Playwright against production builds of web (3100) and API (4100) with Postgres,
  desktop and mobile viewports.
