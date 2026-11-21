# Architecture

```
            ┌──────────────┐   HTTP/JSON    ┌──────────────┐
 browser ──▶│  apps/web    │ ─────────────▶ │  apps/api    │──▶ PostgreSQL (Prisma)
            │  Next.js     │                │  Fastify     │──▶ Redis (BullMQ, Phase 3+)
            └──────┬───────┘                └──────┬───────┘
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
- Theme: `next-themes` toggles a `dark` class on `<html>`; colors are semantic CSS variables
  in `globals.css` (`--surface`, `--muted`, `--profit`, `--loss`, `--accent` …) exposed to
  Tailwind via `@theme inline`.
- UI preferences (sidebar collapsed, theme) live in `localStorage`; no app data does.

## API

- `buildApp(deps)` takes its probes, logger and error reporter as dependencies, so tests use
  `fastify.inject` without real services.
- Logging: pino (pretty in dev, JSON in prod).
- Errors: 5xx details are hidden from clients and passed to an optional reporter
  (Sentry-ready seam).
- `GET /health` → `{ status: ok|degraded, version, uptimeSeconds, timestamp, checks }`.

## Testing

- Unit: Vitest in each package (`pnpm test`; `pnpm test:coverage` enforces core thresholds).
- API integration: `fastify.inject` locally; CI also boots the built API against Postgres and
  Redis service containers.
- E2E: Playwright against a production build, desktop and mobile viewports.
